// File de tâches durable avec pg-boss : les tâches sont rangées dans PostgreSQL (schéma
// « pgboss »), donc aucun Redis n'est nécessaire (voir l'ADR 0015). Une tâche qui échoue est
// retentée plus tard, avec un délai qui double à chaque essai. Toutes les instances de l'API
// peuvent ajouter des tâches ; celles qui ont QUEUE_WORKERS_ENABLED=true les traitent.

// Outils NestJS.
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
// File de tâches et adaptateur pour les transactions Prisma.
import { fromPrisma, PgBoss, type JobWithMetadata, type QueueOptions } from 'pg-boss';
// Métriques.
import { metrics, type ObservableResult } from '@opentelemetry/api';
// Limite du nombre d'erreurs signalées.
import { perMinute } from '@ortm/observability/server';
// Type d'une transaction Prisma.
import type { Prisma } from '@ortm/database';
// Configuration.
import { ENV, type Env } from '../config/env.js';
// Contexte et trace d'un travail de fond.
import { runBackground } from '../telemetry/background.js';
import { TELEMETRY_NAME } from '../telemetry/telemetry.js';
// Signalement des erreurs.
import { ErrorReporterService } from './error-reporter.service.js';

// Schéma PostgreSQL de pg-boss, à part des tables de Prisma.
const SCHEMA = 'pgboss';

// Files de la plateforme : nom technique, libellé pour le back-office, et règles de reprise.
export const QUEUES = {
  // Analyse antivirus d'un fichier téléversé.
  'media-analyse': {
    label: 'Analyse antivirus des fichiers',
    // ClamAV peut être en train de recharger ses signatures : on réessaie souvent au début.
    options: {
      retryLimit: 6,
      retryDelay: 30,
      retryBackoff: true,
      retryDelayMax: 1800,
      expireInSeconds: 600,
    },
  },
  // Préparation d'un numéro de la lettre : liste figée des destinataires, puis paquets d'envoi.
  'lettre-preparation': {
    label: 'Préparation de la lettre d’information',
    options: { retryLimit: 3, retryDelay: 60, retryBackoff: true, expireInSeconds: 900 },
  },
  // Envoi d'un paquet de courriels.
  'lettre-envoi': {
    label: 'Envoi de la lettre d’information',
    // Un serveur de courriel saturé se rétablit en quelques minutes ou quelques heures.
    options: {
      retryLimit: 5,
      retryDelay: 120,
      retryBackoff: true,
      retryDelayMax: 3600,
      expireInSeconds: 900,
    },
  },
} as const satisfies Record<string, { label: string; options: QueueOptions }>;

// Nom d'une file.
export type QueueName = keyof typeof QUEUES;
// Liste des noms.
export const QUEUE_NAMES = Object.keys(QUEUES) as [QueueName, ...QueueName[]];

// Ce que reçoit une fonction de traitement.
export interface QueueJob<T> {
  // Identifiant de la tâche.
  id: string;
  // Données envoyées avec la tâche.
  data: T;
  // Nombre d'essais déjà faits avant celui-ci.
  retryCount: number;
  // Vrai au dernier essai permis : après un nouvel échec, la tâche est abandonnée.
  lastAttempt: boolean;
}

// Fonction de traitement d'une file.
type Handler = (job: QueueJob<never>) => Promise<void>;

// État d'une file, pour le suivi.
export interface QueueState {
  name: QueueName;
  label: string;
  // En attente (prêtes ou différées, nouvel essai compris).
  queued: number;
  // En cours de traitement.
  active: number;
  // Abandonnées après tous les essais, encore gardées en base.
  failed: number;
  // Total gardé en base (terminées comprises, pendant 7 jours).
  total: number;
}

// Tâche abandonnée, pour le suivi.
export interface FailedJob {
  id: string;
  queue: QueueName;
  label: string;
  // Message de la dernière erreur.
  error: string;
  // Nombre d'essais faits.
  attempts: number;
  createdAt: Date;
  failedAt: Date | null;
}

// Message lisible d'une erreur gardée par pg-boss (« output » de la tâche).
function errorText(output: unknown): string {
  // pg-boss range l'erreur sérialisée, avec son message, dans « output ».
  if (output && typeof output === 'object' && 'message' in output)
    return String((output as { message: unknown }).message).slice(0, 500);
  // Forme inconnue.
  return 'Erreur sans message';
}

// Service de la file.
@Injectable()
export class QueueService implements OnApplicationBootstrap, OnModuleDestroy {
  // Journal technique.
  private readonly logger = new Logger('File');
  // Instance de pg-boss, démarrée à la première utilisation.
  private boss: Promise<PgBoss> | null = null;
  // Fonctions de traitement déclarées par les modules.
  private readonly handlers = new Map<QueueName, Handler>();
  // Fin du branchement des fonctions de traitement (attendue par drain()).
  private workers: Promise<void> = Promise.resolve();

  // Nombre de tâches par file et par état, relevé avant chaque envoi des métriques.
  private readonly gauge = metrics
    .getMeter(TELEMETRY_NAME)
    .createObservableGauge('ortm.queue.jobs', { description: 'Tâches de la file, par état' });
  // Fonction de relevé (gardée pour pouvoir la retirer à l'arrêt).
  private readonly observe = async (result: ObservableResult): Promise<void> => {
    // Base injoignable : pas de mesure cette fois-ci.
    const states = await this.states().catch(() => []);
    for (const { name, queued, active, failed } of states)
      for (const [state, count] of Object.entries({ queued, active, failed }))
        result.observe(count, { 'ortm.queue.name': name, 'ortm.queue.state': state });
  };

  // Configuration et signalement des erreurs.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly errors: ErrorReporterService,
  ) {}

  // Un module déclare la fonction qui traite une file (dans son onModuleInit).
  register<T>(name: QueueName, handler: (job: QueueJob<T>) => Promise<void>): void {
    // Une seule fonction par file.
    this.handlers.set(name, handler as Handler);
  }

  // Démarre pg-boss une seule fois, à la première demande. L'export des contrats et les tests
  // qui n'ajoutent aucune tâche n'ouvrent donc aucune connexion.
  private instance(): Promise<PgBoss> {
    // Démarrage partagé ; en cas d'échec, on réessaiera à la prochaine demande.
    this.boss ??= this.start().catch((error: unknown) => {
      this.boss = null;
      throw error;
    });
    return this.boss;
  }

  // Démarrage : schéma à jour, puis files créées ou mises à jour.
  private async start(): Promise<PgBoss> {
    // Les instances qui traitent les tâches surveillent aussi les tâches bloquées et les purges.
    const workers = this.env.QUEUE_WORKERS_ENABLED;
    const boss = new PgBoss({
      connectionString: this.env.DATABASE_URL,
      schema: SCHEMA,
      max: this.env.QUEUE_POOL_SIZE,
      application_name: 'ortm-file',
      supervise: workers,
      // Pas de planification par pg-boss : les tâches régulières restent dans JobsModule.
      schedule: false,
      migrate: true,
    });
    // Une erreur de fond (connexion perdue…) ne doit jamais arrêter l'API. Base coupée, chaque
    // file répète la même sans arrêt : le journal les garde toutes, mais une seule par minute est
    // signalée, pour ne pas noyer les autres erreurs.
    const mayReport = perMinute(1);
    boss.on('error', (error) => {
      this.logger.error(`pg-boss : ${error.message}`);
      if (mayReport()) this.errors.report(error, { source: 'file' });
    });
    // Création ou mise à jour du schéma « pgboss ».
    await boss.start();
    // Chaque file avec ses règles de reprise. Une file existante prend les règles du code.
    for (const name of QUEUE_NAMES) {
      const options = QUEUES[name].options;
      if (await boss.getQueue(name)) await boss.updateQueue(name, options);
      else await boss.createQueue(name, options);
    }
    // Prêt.
    return boss;
  }

  // Attend que pg-boss soit démarré (avant d'ouvrir une transaction qui ajoutera une tâche).
  async ready(): Promise<void> {
    // Démarrage partagé.
    await this.instance();
  }

  // Au démarrage de l'application, branche les fonctions de traitement si cette instance traite.
  onApplicationBootstrap(): void {
    // Rien à traiter ici.
    if (!this.env.QUEUE_WORKERS_ENABLED || this.handlers.size === 0) return;
    // Relevé des compteurs, seulement si les métriques sont envoyées quelque part.
    if (this.env.OTEL_EXPORTER_OTLP_ENDPOINT) this.gauge.addCallback(this.observe);
    // Non attendu : la mise en service de l'API ne dépend pas de la file.
    this.workers = this.startWorkers().catch((error: unknown) => {
      this.logger.error(
        `Traitement de la file impossible : ${error instanceof Error ? error.message : error}`,
      );
      this.errors.report(error, { source: 'file' });
    });
  }

  // Branche une boucle de traitement par file.
  private async startWorkers(): Promise<void> {
    // Instance démarrée.
    const boss = await this.instance();
    for (const [name, handler] of this.handlers) {
      // Une tâche à la fois par file : les envois restent réguliers pour le serveur de courriel.
      // Les métadonnées donnent le nombre d'essais et la limite de la tâche.
      await boss.work(
        name,
        {
          batchSize: 1,
          pollingIntervalSeconds: this.env.QUEUE_POLL_SECONDS,
          includeMetadata: true,
        },
        async (jobs: JobWithMetadata<unknown>[]) => {
          for (const job of jobs) {
            // pg-boss donne la limite d'essais de la tâche elle-même.
            const lastAttempt = job.retryCount >= job.retryLimit;
            // Chaque tâche a son propre identifiant et sa propre trace.
            await runBackground('file', name, async () => {
              try {
                await handler({
                  id: job.id,
                  // Chaque file connaît la forme de ses données (déclarée dans register()).
                  data: job.data as never,
                  retryCount: job.retryCount,
                  lastAttempt,
                });
              } catch (error) {
                // Un échec suivi d'un nouvel essai est normal (antivirus qui redémarre, serveur de
                // courriel saturé). On ne signale que l'abandon.
                if (lastAttempt) this.errors.report(error, { source: 'file', job: name });
                // pg-boss doit voir l'échec pour prévoir la suite.
                throw error;
              }
            });
          }
        },
      );
    }
  }

  // Ajoute une tâche. Avec « tx », elle est écrite dans la même transaction que les données :
  // si la transaction est annulée, la tâche n'existe pas, et si elle réussit, la tâche existe.
  async send<T extends object>(
    name: QueueName,
    data: T,
    tx?: Prisma.TransactionClient,
  ): Promise<string | null> {
    // Instance démarrée.
    const boss = await this.instance();
    // Ajout, éventuellement dans la transaction de Prisma.
    return boss.send(name, data, tx ? { db: fromPrisma(tx) } : {});
  }

  // Ajoute plusieurs tâches d'un coup (une seule requête), avec les règles de reprise de la file.
  async sendMany<T extends object>(
    name: QueueName,
    items: T[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    // Rien à ajouter.
    if (items.length === 0) return;
    // Instance démarrée.
    const boss = await this.instance();
    // Insertion groupée, éventuellement dans la transaction de Prisma.
    await boss.insert(
      name,
      items.map((data) => ({ data })),
      tx ? { db: fromPrisma(tx) } : {},
    );
  }

  // État de chaque file. Les compteurs de getQueues() ne sont mis à jour que par la maintenance
  // de pg-boss (toutes les quelques secondes, et seulement sur une instance qui surveille) : on
  // compte donc directement dans sa table, pour un suivi exact.
  async states(): Promise<QueueState[]> {
    // Un comptage par file et par état.
    const { rows } = await (await this.instance()).getDb().executeSql(
      `SELECT name, state, count(*)::int AS count
         FROM ${SCHEMA}.job
        WHERE name = ANY($1::text[])
        GROUP BY name, state`,
      [QUEUE_NAMES],
    );
    // Nombre de tâches d'une file dans les états donnés.
    const count = (name: QueueName, states?: string[]) =>
      (rows as { name: string; state: string; count: number }[])
        .filter((row) => row.name === name && (!states || states.includes(row.state)))
        .reduce((sum, row) => sum + row.count, 0);
    // Forme du suivi, dans l'ordre de la liste.
    return QUEUE_NAMES.map((name) => ({
      name,
      label: QUEUES[name].label,
      // Nouvelles, ou en attente d'un nouvel essai.
      queued: count(name, ['created', 'retry']),
      active: count(name, ['active']),
      failed: count(name, ['failed']),
      total: count(name),
    }));
  }

  // Dernières tâches abandonnées, toutes files confondues.
  async failures(limit = 20): Promise<FailedJob[]> {
    // pg-boss ne filtre pas ses recherches par état : on lit sa table, avec sa propre connexion.
    const { rows } = await (await this.instance()).getDb().executeSql(
      `SELECT id, name, retry_count, output, created_on, completed_on
         FROM ${SCHEMA}.job
        WHERE name = ANY($1::text[]) AND state = 'failed'
        ORDER BY completed_on DESC NULLS LAST
        LIMIT $2`,
      [QUEUE_NAMES, limit],
    );
    // Forme du suivi.
    return (rows as Record<string, unknown>[]).map((row) => {
      const queue = row['name'] as QueueName;
      return {
        id: String(row['id']),
        queue,
        label: QUEUES[queue].label,
        error: errorText(row['output']),
        attempts: Number(row['retry_count']) + 1,
        createdAt: new Date(row['created_on'] as string),
        failedAt: row['completed_on'] ? new Date(row['completed_on'] as string) : null,
      };
    });
  }

  // Relance une tâche abandonnée. Renvoie faux si elle n'existe pas ou n'est pas abandonnée.
  async retry(name: QueueName, id: string): Promise<boolean> {
    // Instance démarrée.
    const boss = await this.instance();
    // La tâche doit être en échec : on ne relance pas une tâche en cours ou réussie.
    const [job] = await boss.findJobs(name, { id });
    if (job?.state !== 'failed') return false;
    // Retour dans la file.
    const result = await boss.retry(name, id);
    return result.affected > 0;
  }

  // Traite tout de suite les tâches prêtes (tests et scripts) ; renvoie le nombre traité.
  async drain(): Promise<number> {
    // Les boucles de traitement doivent être branchées.
    await this.workers;
    // Pas de boucle sur cette instance.
    if (!this.boss || !this.env.QUEUE_WORKERS_ENABLED) return 0;
    // Passage sans attendre l'intervalle d'interrogation.
    return (await (await this.boss).drain({ timeoutSeconds: 60 })).processed;
  }

  // Efface toutes les tâches (tests uniquement).
  async clear(): Promise<void> {
    // Rien à effacer si pg-boss n'a jamais démarré.
    if (!this.boss) return;
    await (await this.boss).deleteAllJobs();
  }

  // Arrêt propre : on attend un peu la fin des tâches en cours.
  async onModuleDestroy(): Promise<void> {
    // Le dernier envoi des métriques a lieu après : il ne doit pas rouvrir la file.
    this.gauge.removeCallback(this.observe);
    // Jamais démarré.
    if (!this.boss) return;
    const boss = await this.boss.catch(() => null);
    await boss?.stop({ graceful: true, timeout: 10_000 });
  }
}
