// Envoi de la lettre d'information par la file de tâches.
// 1. Le back-office crée un numéro : il est enregistré avec une tâche « lettre-preparation »,
//    dans la même transaction.
// 2. La préparation fige la liste des abonnés confirmés (une ligne d'envoi par adresse) et ajoute
//    des tâches « lettre-envoi » de 50 adresses chacune, toujours dans une seule transaction.
// 3. Chaque paquet envoie ses courriels un par un. Une adresse en échec reste « en attente » et
//    la tâche échoue : pg-boss la relance plus tard, et seuls les envois ratés repartent.
// Le suivi se lit dans les lignes d'envoi : envoyées, en attente, en échec.

// Outils NestJS.
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
// Types du domaine.
import type { NewsletterIssueInput, Pagination } from '@ortm/domain';
// Types Prisma.
import type { NewsletterIssue } from '@ortm/database';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Erreurs.
import { notFound } from '../../common/errors.js';
// Assainissement.
import { cleanText } from '../../common/html.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Empreinte d'un jeton.
import { sha256 } from '../../common/crypto.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { QueueService, type QueueJob } from '../../infra/queue.service.js';
// Jeton de désinscription.
import { unsubscribeToken } from './unsubscribe-token.js';

// Adresses par tâche d'envoi : un échec ne fait repartir que ce petit paquet.
export const BATCH_SIZE = 50;

// Données d'une tâche de préparation.
interface PrepareJob {
  issueId: string;
}

// Données d'une tâche d'envoi.
interface SendJob {
  issueId: string;
  subscriberIds: string[];
}

// Retire les caractères de contrôle (sauf tabulation et saut de ligne) : invisibles, ils sont
// parfois mal compris par les messageries.
function plainText(value: string): string {
  return [...value]
    .filter((char) => {
      // Code du caractère.
      const code = char.codePointAt(0) ?? 0;
      // Tabulation, saut de ligne, ou caractère imprimable.
      return code === 9 || code === 10 || (code >= 32 && code !== 127);
    })
    .join('');
}

// Compteurs d'un numéro.
interface Counts {
  sent: number;
  pending: number;
  failed: number;
}

// Service de la lettre d'information.
@Injectable()
export class NewsletterService implements OnModuleInit {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly queue: QueueService,
  ) {}

  // Les deux files de la lettre et leur traitement.
  onModuleInit(): void {
    // Préparation d'un numéro.
    this.queue.register<PrepareJob>('lettre-preparation', (job) => this.prepare(job.data.issueId));
    // Envoi d'un paquet.
    this.queue.register<SendJob>('lettre-envoi', (job) => this.sendBatch(job));
  }

  // Compteurs par état, pour une liste de numéros.
  private async counts(issueIds: string[]): Promise<Map<string, Counts>> {
    // Un regroupement par numéro et par état.
    const rows = await this.prisma.client.newsletterDelivery.groupBy({
      by: ['issueId', 'status'],
      where: { issueId: { in: issueIds } },
      _count: { _all: true },
    });
    // Rangement par numéro.
    const result = new Map<string, Counts>();
    for (const row of rows) {
      const counts = result.get(row.issueId) ?? { sent: 0, pending: 0, failed: 0 };
      if (row.status === 'ENVOYEE') counts.sent = row._count._all;
      else if (row.status === 'ECHEC') counts.failed = row._count._all;
      else counts.pending = row._count._all;
      result.set(row.issueId, counts);
    }
    return result;
  }

  // Représentation d'un numéro, avec son état d'avancement.
  private toDto(issue: NewsletterIssue & { createdBy: { displayName: string } }, counts?: Counts) {
    // Compteurs à zéro tant que la liste n'est pas préparée.
    const { sent, pending, failed } = counts ?? { sent: 0, pending: 0, failed: 0 };
    // État lisible : préparation, envoi en cours, terminé (avec ou sans échecs).
    const status = !issue.preparedAt
      ? 'PREPARATION'
      : pending > 0
        ? 'EN_COURS'
        : failed > 0
          ? 'TERMINE_AVEC_ECHECS'
          : 'TERMINE';
    return {
      id: issue.id,
      subject: issue.subject,
      body: issue.body,
      createdBy: issue.createdBy.displayName,
      createdAt: issue.createdAt,
      preparedAt: issue.preparedAt,
      completedAt: issue.completedAt,
      recipientCount: issue.recipientCount,
      sent,
      pending,
      failed,
      status,
    };
  }

  // Abonnés confirmés à cet instant.
  async audience(): Promise<{ confirmed: number }> {
    return {
      confirmed: await this.prisma.client.newsletterSubscriber.count({
        where: { status: 'CONFIRME' },
      }),
    };
  }

  // Liste des numéros, du plus récent au plus ancien.
  async issues(query: Pagination) {
    // La page et le total.
    const [rows, total] = await Promise.all([
      this.prisma.client.newsletterIssue.findMany({
        orderBy: { createdAt: 'desc' },
        include: { createdBy: { select: { displayName: true } } },
        ...pageArgs(query),
      }),
      this.prisma.client.newsletterIssue.count(),
    ]);
    // Compteurs de la page.
    const counts = await this.counts(rows.map((row) => row.id));
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toDto(row, counts.get(row.id))),
      total,
      query,
    );
  }

  // Un numéro.
  async issue(id: string) {
    // Recherche en base.
    const row = await this.prisma.client.newsletterIssue.findUnique({
      where: { id },
      include: { createdBy: { select: { displayName: true } } },
    });
    // Introuvable.
    if (!row) throw notFound('Numéro introuvable');
    // Avec ses compteurs.
    return this.toDto(row, (await this.counts([id])).get(id));
  }

  // Crée un numéro et lance son envoi.
  async create(actor: AuthenticatedActor, input: NewsletterIssueInput) {
    // La file doit être prête avant d'ouvrir la transaction.
    await this.queue.ready();
    // Numéro et tâche de préparation, ensemble ou pas du tout.
    const row = await this.prisma.transaction(async (tx) => {
      const created = await tx.newsletterIssue.create({
        data: {
          subject: cleanText(input.subject),
          // Texte simple, sans caractères de contrôle invisibles.
          body: plainText(input.body),
          createdById: actor.id,
        },
        include: { createdBy: { select: { displayName: true } } },
      });
      await this.queue.send<PrepareJob>('lettre-preparation', { issueId: created.id }, tx);
      return created;
    });
    // On note l'action dans l'audit.
    await this.audit.record({
      action: 'lettre.envoyer',
      entityType: 'NewsletterIssue',
      entityId: row.id,
      details: { objet: row.subject },
    });
    // Numéro en préparation.
    return this.toDto(row);
  }

  // Préparation (tâche) : liste figée des destinataires et paquets d'envoi. Une seule transaction :
  // si elle échoue, rien n'est écrit et la tâche est relancée ; si elle réussit, la relance ne
  // fait plus rien.
  async prepare(issueId: string): Promise<void> {
    await this.prisma.transaction(async (tx) => {
      // Verrou sur le numéro : deux préparations en même temps attendent l'une l'autre.
      const [issue] = await tx.$queryRaw<{ prepared_at: Date | null }[]>`
        SELECT prepared_at FROM newsletter_issues WHERE id = ${issueId}::uuid FOR UPDATE`;
      // Numéro supprimé ou déjà préparé.
      if (!issue || issue.prepared_at) return;
      // Une ligne d'envoi par abonné confirmé à cet instant.
      await tx.$executeRaw`
        INSERT INTO newsletter_deliveries (issue_id, subscriber_id)
        SELECT ${issueId}::uuid, id FROM newsletter_subscribers WHERE status = 'CONFIRME'
        ON CONFLICT DO NOTHING`;
      // Destinataires, dans un ordre stable.
      const recipients = await tx.newsletterDelivery.findMany({
        where: { issueId },
        select: { subscriberId: true },
        orderBy: { subscriberId: 'asc' },
      });
      // Paquets de 50 adresses.
      const batches: SendJob[] = [];
      for (let start = 0; start < recipients.length; start += BATCH_SIZE)
        batches.push({
          issueId,
          subscriberIds: recipients.slice(start, start + BATCH_SIZE).map((r) => r.subscriberId),
        });
      // Tâches d'envoi, dans la même transaction.
      await this.queue.sendMany('lettre-envoi', batches, tx);
      // Liste figée ; un numéro sans destinataire est terminé tout de suite.
      await tx.newsletterIssue.update({
        where: { id: issueId },
        data: {
          recipientCount: recipients.length,
          preparedAt: new Date(),
          ...(recipients.length === 0 ? { completedAt: new Date() } : {}),
        },
      });
    });
  }

  // Envoi d'un paquet (tâche). Les adresses déjà servies sont sautées : une relance ne renvoie
  // jamais un courriel parti. Les échecs d'un essai qui n'est pas le dernier restent « en
  // attente » et font échouer la tâche, que pg-boss relancera plus tard.
  async sendBatch(job: QueueJob<SendJob>): Promise<void> {
    // Numéro à envoyer.
    const issue = await this.prisma.client.newsletterIssue.findUnique({
      where: { id: job.data.issueId },
    });
    if (!issue) return;
    // Envois encore à faire dans ce paquet (une relance manuelle reprend aussi les échecs).
    const deliveries = await this.prisma.client.newsletterDelivery.findMany({
      where: {
        issueId: issue.id,
        subscriberId: { in: job.data.subscriberIds },
        status: { in: ['EN_ATTENTE', 'ECHEC'] },
      },
      include: { subscriber: { select: { email: true, status: true, unsubscribeHash: true } } },
    });
    // Nombre d'échecs de ce passage.
    let failures = 0;
    for (const delivery of deliveries) {
      // Clé de la ligne d'envoi.
      const where = {
        issueId_subscriberId: { issueId: issue.id, subscriberId: delivery.subscriberId },
      };
      // Désinscrit depuis la préparation : on ne lui écrit plus, et il sort du compte.
      if (delivery.subscriber.status !== 'CONFIRME') {
        await this.prisma.client.newsletterDelivery.delete({ where });
        continue;
      }
      // Jeton de désinscription de cette adresse.
      const token = unsubscribeToken(this.env.ENCRYPTION_KEY, delivery.subscriber.email);
      // Abonné inscrit avant les jetons calculés (étape 7) : on enregistre l'empreinte du jeton
      // calculé, pour que le lien de ce courriel fonctionne.
      if (delivery.subscriber.unsubscribeHash !== sha256(token))
        await this.prisma.client.newsletterSubscriber.update({
          where: { id: delivery.subscriberId },
          data: { unsubscribeHash: sha256(token) },
        });
      try {
        // Envoi réel : une erreur du serveur de courriel remonte ici.
        await this.mail.deliver(this.message(issue, delivery.subscriber.email, token));
        // Courriel parti.
        await this.prisma.client.newsletterDelivery.update({
          where,
          data: {
            status: 'ENVOYEE',
            sentAt: new Date(),
            attempts: { increment: 1 },
            lastError: null,
          },
        });
      } catch (error) {
        failures += 1;
        // Message d'erreur sans l'adresse (le journal ne garde aucune donnée personnelle).
        const message = (error instanceof Error ? error.message : 'Erreur inconnue')
          .replaceAll(delivery.subscriber.email, '[adresse]')
          .slice(0, 300);
        // Dernier essai : échec définitif ; sinon nouvel essai prévu.
        await this.prisma.client.newsletterDelivery.update({
          where,
          data: {
            status: job.lastAttempt ? 'ECHEC' : 'EN_ATTENTE',
            attempts: { increment: 1 },
            lastError: message,
          },
        });
      }
    }
    // Plus rien en attente pour ce numéro : il est terminé.
    const pending = await this.prisma.client.newsletterDelivery.count({
      where: { issueId: issue.id, status: 'EN_ATTENTE' },
    });
    if (pending === 0)
      await this.prisma.client.newsletterIssue.updateMany({
        where: { id: issue.id, completedAt: null },
        data: { completedAt: new Date() },
      });
    // Des échecs : la tâche échoue, pour être relancée (ou signalée au dernier essai).
    if (failures > 0)
      throw new Error(`${failures} envoi(s) en échec sur ${deliveries.length} dans ce paquet`);
  }

  // Courriel d'un numéro pour une adresse, avec son lien de désinscription.
  private message(issue: NewsletterIssue, email: string, token: string) {
    // Page de désinscription du site (le jeton reste dans l'ancre, jamais envoyé au serveur web).
    const page = `${this.env.PUBLIC_WEB_URL}/newsletter/desinscription#token=${token}`;
    // Désinscription en un clic par la messagerie (RFC 8058), qui appelle l'API directement.
    const oneClick = `${this.env.PUBLIC_API_URL}/api/v1/newsletter/one-click?token=${token}`;
    return {
      to: email,
      subject: issue.subject,
      text: `${issue.body}\n\n--\nVous recevez ce courriel parce que vous êtes inscrit à la lettre d'information de l'ORTM.\nPour vous désinscrire : ${page}`,
      headers: {
        'List-Unsubscribe': `<${oneClick}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
  }
}
