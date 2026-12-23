// Réglages HTTP communs au serveur réel et aux tests de bout en bout.

// Application Express de NestJS.
import type { NestExpressApplication } from '@nestjs/platform-express';
// Documentation OpenAPI.
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
// Types Express.
import type { NextFunction, Request, Response } from 'express';
// En-têtes de sécurité.
import helmet from 'helmet';
// Contexte de requête.
import { requestContextMiddleware } from '../common/request-context.js';
// Mot de passe de la documentation en ligne.
import { docsGuard } from '../common/docs-guard.js';
// Configuration.
import type { Env } from '../config/env.js';
// Trace et durée des requêtes.
import { telemetryMiddleware } from '../telemetry/http.js';

// Préfixe et version de l'API REST.
export const API_PREFIX = 'api/v1';

// Construit le document OpenAPI.
export function buildOpenApi(app: NestExpressApplication): OpenAPIObject {
  // Métadonnées.
  const config = new DocumentBuilder()
    .setTitle('API ORTM')
    .setDescription(
      'API REST de la plateforme de l’Office de Radio et Télévision du Mali. ' +
        'Erreurs au format application/problem+json (RFC 9457).',
    )
    .setVersion('1.0')
    // Authentification par jeton porteur.
    .addBearerAuth()
    .build();
  // Les schémas Zod sont convertis automatiquement par @nestjs/swagger 12.
  return SwaggerModule.createDocument(app, config);
}

// Applique tous les réglages.
export function configureApp(app: NestExpressApplication, env: Env): void {
  // Nombre de proxys de confiance : condition d'une adresse IP fiable.
  app.set('trust proxy', env.TRUST_PROXY);
  // Ne révèle pas la technologie utilisée.
  app.disable('x-powered-by');
  // Contexte : doit être le premier intergiciel.
  app.use(requestContextMiddleware(env.BFF_SHARED_SECRET));
  // Trace et durée : juste après, pour couvrir tout le reste du traitement.
  app.use(telemetryMiddleware());
  // Swagger et GraphiQL demandent un mot de passe quand DOCS_USER et DOCS_PASSWORD sont définis.
  app.use(docsGuard(env.DOCS_USER, env.DOCS_PASSWORD));
  // Politique stricte : une API ne charge aucune ressource.
  const strict = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    // HTTPS imposé pendant un an en production.
    strictTransportSecurity:
      env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    // Les médias sont affichés par le site, hébergé sur un autre domaine.
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });
  // Variante pour les explorateurs interactifs, qui ont besoin de leurs scripts.
  const relaxed = helmet({ contentSecurityPolicy: false, strictTransportSecurity: false });
  // Choix selon le chemin.
  app.use((request: Request, response: Response, next: NextFunction) => {
    // Explorateurs seulement s'ils sont activés.
    const explorer =
      (env.SWAGGER_ENABLED && request.path.startsWith('/docs')) ||
      (env.GRAPHQL_INTROSPECTION && request.path === '/graphql');
    // On applique la politique.
    return (explorer ? relaxed : strict)(request, response, next);
  });
  // Taille maximale d'un corps JSON : un long article tient largement.
  app.useBodyParser('json', { limit: '1mb' });
  // Origines exactes, sans cookie.
  app.enableCors({
    origin: env.WEB_ORIGINS,
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['authorization', 'content-type', 'idempotency-key', 'x-request-id'],
    exposedHeaders: ['x-request-id', 'retry-after', 'idempotent-replayed'],
    maxAge: 600,
  });
  // Préfixe REST ; GraphQL reste sur /graphql.
  app.setGlobalPrefix(API_PREFIX);
  // Arrêt propre (fin des requêtes, fermeture de la base).
  app.enableShutdownHooks();
  // Documentation interactive.
  if (env.SWAGGER_ENABLED)
    SwaggerModule.setup('docs', app, () => buildOpenApi(app), {
      jsonDocumentUrl: 'docs/openapi.json',
      swaggerOptions: { persistAuthorization: false },
    });
}
