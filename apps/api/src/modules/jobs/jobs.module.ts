// Tâches planifiées : toutes idempotentes, donc sans risque avec plusieurs instances.

// Outils NestJS.
import { Inject, Injectable, Logger, Module, type OnApplicationBootstrap } from '@nestjs/common';
// Planification.
import { Cron, CronExpression } from '@nestjs/schedule';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Accès à la base.
import { PrismaService } from '../../infra/prisma.service.js';
// Services métier.
import { ArticlesModule } from '../articles/articles.module.js';
import { ArticlesService } from '../articles/articles.service.js';
import { LivesModule } from '../lives/lives.module.js';
import { LivesService } from '../lives/lives.service.js';

// Un jour en millisecondes.
const DAY = 86_400_000;
// Conservation de l'historique de connexion : 365 jours (à valider par l'ORTM).
const LOGIN_RETENTION_DAYS = 365;

// Exécute les tâches.
@Injectable()
export class JobsService implements OnApplicationBootstrap {
  // Journal technique.
  private readonly logger = new Logger('Tâches');
  // Tâches en cours : évite qu'une tâche lente se chevauche elle-même.
  private readonly running = new Set<string>();

  // NestJS nous fournit ces services.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly articles: ArticlesService,
    private readonly lives: LivesService,
  ) {}

  // Encadre une tâche : activation, chevauchement et erreurs.
  private async run(name: string, task: () => Promise<number>): Promise<void> {
    // Désactivée ou déjà en cours.
    if (!this.env.JOBS_ENABLED || this.running.has(name)) return;
    // Marque le début.
    this.running.add(name);
    try {
      // Exécution.
      const count = await task();
      // Trace utile seulement s'il s'est passé quelque chose.
      if (count > 0) this.logger.log(`${name} : ${count} élément(s)`);
    } catch (error) {
      // Une erreur ne doit jamais arrêter l'API.
      this.logger.error(`${name} : ${error instanceof Error ? error.message : 'erreur'}`);
    } finally {
      // Marque la fin.
      this.running.delete(name);
    }
  }

  // Rattrapage au démarrage (hébergement mis en veille, redéploiement).
  onApplicationBootstrap(): void {
    // Non attendu : ne retarde pas la mise en service.
    void this.everyMinute();
  }

  // Chaque minute.
  @Cron(CronExpression.EVERY_MINUTE)
  async everyMinute(): Promise<void> {
    // On publie les articles planifiés.
    await this.run('publication', () => this.articles.publishDue());
    // Suivi des directs et des replays.
    await this.run('directs', () => this.lives.reconcile());
  }

  // Chaque nuit à 3 h, heure de Bamako.
  @Cron('0 3 * * *', { timeZone: 'Africa/Bamako' })
  async nightly(): Promise<void> {
    // Purge des données devenues inutiles.
    await this.run('purge', async () => {
      // Date relative.
      const before = (days: number) => new Date(Date.now() - days * DAY);
      // Suppressions indépendantes.
      const results = await Promise.all([
        // Clés d'idempotence de plus d'un jour.
        this.prisma.client.idempotencyKey.deleteMany({
          where: { createdAt: { lt: before(1) } },
        }),
        // Jetons de mot de passe expirés.
        this.prisma.client.passwordToken.deleteMany({
          where: { expiresAt: { lt: before(1) } },
        }),
        // Sessions terminées depuis 30 jours.
        this.prisma.client.session.deleteMany({
          where: { OR: [{ expiresAt: { lt: before(30) } }, { revokedAt: { lt: before(30) } }] },
        }),
        // Historique de connexion ancien.
        this.prisma.client.loginEvent.deleteMany({
          where: { createdAt: { lt: before(LOGIN_RETENTION_DAYS) } },
        }),
        // Inscriptions jamais confirmées.
        this.prisma.client.newsletterSubscriber.deleteMany({
          where: { status: 'EN_ATTENTE', confirmExpires: { lt: before(7) } },
        }),
      ]);
      // Total supprimé.
      return results.reduce((total, result) => total + result.count, 0);
    });
  }
}

// On déclare le module.
@Module({
  // Services exécutés.
  imports: [ArticlesModule, LivesModule],
  // Tâches.
  providers: [JobsService],
})
export class JobsModule {}
