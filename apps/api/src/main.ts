// Point d'entrée du serveur API.

// Métadonnées nécessaires à l'injection de dépendances ; doit rester en première position.
import 'reflect-metadata';
// Fabrique d'application.
import { NestFactory } from '@nestjs/core';
// Application Express.
import type { NestExpressApplication } from '@nestjs/platform-express';
// Journal structuré.
import { Logger } from 'nestjs-pino';
// Module racine.
import { AppModule } from './app/app.module.js';
// Réglages HTTP.
import { configureApp } from './app/configure-app.js';
// Configuration.
import { loadEnv } from './config/env.js';
// Signalement des erreurs.
import { ErrorReporterService } from './infra/error-reporter.service.js';
// Traces et métriques.
import { startTelemetry } from './telemetry/telemetry.js';

// Démarre le serveur.
async function bootstrap(): Promise<void> {
  // Configuration validée avant toute autre chose.
  const env = loadEnv();
  // Une erreur que personne n'attrape laisse le programme dans un état inconnu : on la signale,
  // puis on s'arrête, et l'hébergeur relance l'API. Une promesse refusée arrive ici aussi.
  const errors = new ErrorReporterService(env);
  process.on('uncaughtException', (error) => {
    console.error(error);
    errors.report(error, { source: 'processus' });
    // On laisse deux secondes au plus à l'envoi.
    void errors.flush().finally(() => process.exit(1));
  });
  // Avant l'application : elle crée ses métriques au démarrage.
  const telemetry = await startTelemetry(env);
  // Application ; les premiers messages attendent le journal structuré.
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    bufferLogs: true,
  });
  // Journal.
  const logger = app.get(Logger);
  // Remplace le journal par défaut.
  app.useLogger(logger);
  // Réglages HTTP.
  configureApp(app, env);
  // Sur SIGTERM (redéploiement), NestJS ferme les modules : la file finit sa tâche en cours.
  app.enableShutdownHooks();
  // Écoute sur toutes les interfaces (conteneur).
  await app.listen(env.PORT, '0.0.0.0');
  // Adresses utiles.
  logger.log(`API prête : ${env.PUBLIC_API_URL}/api/v1/health/ready`);
  // Traces et métriques.
  if (telemetry) logger.log('OpenTelemetry actif');
  // Documentation.
  if (env.SWAGGER_ENABLED) logger.log(`Swagger : ${env.PUBLIC_API_URL}/docs`);
  // GraphQL.
  if (env.GRAPHQL_INTROSPECTION) logger.log(`GraphiQL : ${env.PUBLIC_API_URL}/graphql`);
}

// Échec au démarrage : message clair et code d'erreur pour l'hébergeur.
bootstrap().catch((error: unknown) => {
  // Message sans valeur secrète.
  console.error(error instanceof Error ? error.message : error);
  // Code d'erreur.
  process.exit(1);
});
