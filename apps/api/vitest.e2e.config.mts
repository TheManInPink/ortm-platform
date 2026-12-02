// Tests de bout en bout de l'API : application complète et vraie base PostgreSQL.

// Résolution de modules identique à celle de Node.js.
import { createRequire } from 'node:module';
// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// Fichier réellement chargé par Node.js pour « graphql ».
const graphqlEntry = createRequire(import.meta.url).resolve('graphql');

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache séparé des tests unitaires.
  cacheDir: '../../node_modules/.vite/apps/api-e2e',
  // Évite de charger « graphql » en double (versions CommonJS et ESM), ce que Node.js ne fait pas.
  resolve: { alias: [{ find: /^graphql$/, replacement: graphqlEntry }] },
  test: {
    // Nom affiché.
    name: 'api-e2e',
    // Exécution unique.
    watch: false,
    // Fonctions globales.
    globals: true,
    // Environnement serveur.
    environment: 'node',
    // Tests de bout en bout uniquement.
    include: ['test/**/*.e2e-spec.ts'],
    // Migrations et peuplement avant l'ensemble des tests.
    globalSetup: ['test/global-setup.ts'],
    // Une seule base : les fichiers s'exécutent l'un après l'autre.
    fileParallelism: false,
    // Argon2 et démarrage de l'application demandent du temps.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Rapport standard.
    reporters: ['default'],
  },
}));
