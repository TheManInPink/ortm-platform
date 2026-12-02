// Configuration de la CLI Prisma 7 (migrations, génération, peuplement).

// Vérifie la présence du fichier .env.
import { existsSync } from 'node:fs';
// Construit des chemins absolus.
import { resolve } from 'node:path';
// Fonction de configuration typée.
import { defineConfig } from 'prisma/config';

// Emplacement du fichier .env à la racine du dépôt.
const envFile = resolve(import.meta.dirname, '../../.env');
// Prisma 7 ne charge plus .env automatiquement : on le fait avec la fonction native de Node.js.
if (existsSync(envFile)) process.loadEnvFile(envFile);

// On exporte la configuration.
export default defineConfig({
  // Schéma de la base.
  schema: 'prisma/schema.prisma',
  // Migrations et script de peuplement.
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // PRISMA_DATABASE_URL permet aux tests de viser une autre base ;
  // la valeur factice autorise « prisma generate » en CI, sans base de données.
  datasource: {
    url:
      process.env['PRISMA_DATABASE_URL'] ??
      process.env['DATABASE_URL'] ??
      'postgresql://generate:only@localhost:5432/none',
  },
});
