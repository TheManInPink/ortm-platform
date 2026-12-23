// Module racine : assemble l'infrastructure, la sécurité et les modules métier.

// Outils NestJS.
import { Module, type DynamicModule } from '@nestjs/common';
// Jetons globaux.
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
// Planification.
import { ScheduleModule } from '@nestjs/schedule';
// Limitation de débit.
import { ThrottlerModule } from '@nestjs/throttler';
// Journalisation structurée.
import { LoggerModule } from 'nestjs-pino';
// Type de requête.
import type { IncomingMessage } from 'node:http';
// Éléments communs.
import { IdempotencyInterceptor } from '../common/idempotency.interceptor.js';
import { ProblemFilter } from '../common/problem.filter.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { currentContext } from '../common/request-context.js';
import { validationPipe } from '../common/validation.js';
// Configuration.
import type { Env } from '../config/env.js';
// GraphQL.
import { OrtmGraphqlModule } from '../graphql/graphql.module.js';
// Infrastructure.
import { InfraModule } from '../infra/infra.module.js';
// Modules métier.
import { ArticlesModule } from '../modules/articles/articles.module.js';
import { AuthGuard } from '../modules/auth/auth.guard.js';
import { AuthModule } from '../modules/auth/auth.module.js';
import { BroadcastModule } from '../modules/broadcast/broadcast.module.js';
import { CatalogModule } from '../modules/catalog/catalog.module.js';
import { InstitutionModule } from '../modules/institution/institution.module.js';
import { JobsModule } from '../modules/jobs/jobs.module.js';
import { LivesModule } from '../modules/lives/lives.module.js';
import { MediaModule } from '../modules/media/media.module.js';
import { NewsletterModule } from '../modules/newsletter/newsletter.module.js';
import { SettingsModule } from '../modules/settings/settings.module.js';
import { SiteModule } from '../modules/site/site.module.js';
import { UsersModule } from '../modules/users/users.module.js';
import { WebVitalsModule } from '../modules/web-vitals/web-vitals.module.js';
// Traces et métriques.
import { TelemetryLifecycle } from '../telemetry/telemetry.js';

// Module racine.
@Module({})
export class AppModule {
  // Construit l'application à partir d'une configuration validée.
  static forRoot(env: Env): DynamicModule {
    // Définition dynamique.
    return {
      module: AppModule,
      imports: [
        // Journal JSON structuré.
        LoggerModule.forRoot({
          pinoHttp: {
            // Niveau.
            level: env.LOG_LEVEL,
            // Même identifiant de corrélation que le contexte de requête.
            genReqId: (request: IncomingMessage & { id?: unknown }) =>
              typeof request.id === 'string' ? request.id : 'inconnu',
            // Les en-têtes (jetons, cookies) et les corps ne sont jamais journalisés.
            serializers: {
              req: (request: { id: string; method: string; url: string }) => ({
                id: request.id,
                method: request.method,
                // Les paramètres d'URL peuvent contenir des données personnelles.
                path: request.url.split('?')[0],
              }),
              res: (response: { statusCode: number }) => ({ statusCode: response.statusCode }),
            },
            // Identifiant de la trace OpenTelemetry, pour passer d'une ligne du journal à sa trace.
            customProps: (request: IncomingMessage & { traceId?: string }) =>
              request.traceId ? { traceId: request.traceId } : {},
            // Les sondes de santé ne polluent pas le journal.
            autoLogging: {
              ignore: (request: IncomingMessage) => request.url?.includes('/health/') ?? false,
            },
            // Affichage lisible en développement.
            ...(env.NODE_ENV === 'development'
              ? { transport: { target: 'pino-pretty', options: { singleLine: true } } }
              : {}),
          },
        }),
        // Requêtes par minute et par route : 240 par visiteur par défaut, et un plafond à part,
        // plus haut, pour un front de confiance qui lit pour lui-même (le cache du site). Les
        // routes sensibles (connexion, lettre d'information) gardent leur propre limite.
        ThrottlerModule.forRoot({
          throttlers: [
            {
              ttl: 60_000,
              limit: () =>
                currentContext()?.trustedServer
                  ? env.RATE_LIMIT_SERVER_PER_MINUTE
                  : env.RATE_LIMIT_PER_MINUTE,
            },
          ],
          skipIf: () => !env.RATE_LIMIT_ENABLED,
        }),
        // Tâches planifiées.
        ScheduleModule.forRoot(),
        // Base de données, stockage, courriel, audit.
        InfraModule.forRoot(env),
        // API GraphQL.
        OrtmGraphqlModule.forRoot(env),
        // Modules métier.
        ArticlesModule,
        AuthModule,
        BroadcastModule,
        CatalogModule,
        InstitutionModule,
        JobsModule,
        LivesModule,
        MediaModule,
        NewsletterModule,
        SettingsModule,
        SiteModule,
        UsersModule,
        WebVitalsModule,
      ],
      providers: [
        // Ordre important : le débit est contrôlé avant l'authentification.
        { provide: APP_GUARD, useClass: RateLimitGuard },
        // Authentification et autorisation, refus par défaut.
        { provide: APP_GUARD, useClass: AuthGuard },
        // On valide les entrées.
        { provide: APP_PIPE, useFactory: validationPipe },
        // Idempotence.
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
        // Erreurs normalisées.
        { provide: APP_FILTER, useClass: ProblemFilter },
        // À l'arrêt, les dernières traces et métriques partent.
        TelemetryLifecycle,
      ],
    };
  }
}
