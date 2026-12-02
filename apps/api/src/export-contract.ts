// Écrit les contrats de l'API (OpenAPI et schéma GraphQL) dans apps/api/contract.
// La CI compare ces fichiers à ceux du dépôt : un changement de contrat ne passe jamais inaperçu.
// Utilisation : pnpm nx run api:contract

// Métadonnées d'injection, comme dans main.ts.
import 'reflect-metadata';
// Écriture des fichiers.
import { mkdirSync, writeFileSync } from 'node:fs';
// Chemins.
import { resolve } from 'node:path';
// Fabrique d'application.
import { NestFactory } from '@nestjs/core';
// Application Express.
import type { NestExpressApplication } from '@nestjs/platform-express';
// Accès au schéma GraphQL construit par NestJS.
import { GraphQLSchemaHost } from '@nestjs/graphql';
// Conversion du schéma en texte SDL.
import { printSchema } from 'graphql';
// Application et réglages.
import { AppModule } from './app/app.module.js';
import { buildOpenApi, configureApp } from './app/configure-app.js';
import { loadEnv } from './config/env.js';

// Dossier de sortie (apps/api/contract).
const outDir = resolve(import.meta.dirname, '..', 'contract');

// On construit l'application sans démarrer de serveur ni de tâche.
const env = loadEnv({
  ...process.env,
  // Aucune connexion n'est ouverte : Prisma ne se connecte qu'à la première requête.
  DATABASE_URL: process.env['DATABASE_URL'] ?? 'postgresql://contrat:contrat@127.0.0.1:1/contrat',
  JWT_SECRET: process.env['JWT_SECRET'] ?? 'x'.repeat(40),
  ENCRYPTION_KEY: process.env['ENCRYPTION_KEY'] ?? Buffer.alloc(32).toString('base64'),
  JOBS_ENABLED: 'false',
  LOG_LEVEL: 'silent',
});
// Application en mémoire.
const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
  logger: false,
});
// Mêmes routes et préfixes qu'en vrai.
configureApp(app, env);
// Initialisation (construit le schéma GraphQL).
await app.init();
// Dossier de sortie.
mkdirSync(outDir, { recursive: true });
// Contrat REST, trié par NestJS de façon stable.
writeFileSync(resolve(outDir, 'openapi.json'), `${JSON.stringify(buildOpenApi(app), null, 2)}\n`);
// Contrat GraphQL.
writeFileSync(
  resolve(outDir, 'schema.graphql'),
  `${printSchema(app.get(GraphQLSchemaHost).schema)}\n`,
);
// Fermeture propre.
await app.close();
// Message de fin.
console.log(`Contrats écrits dans ${outDir}`);
