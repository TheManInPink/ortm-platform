// Tests unitaires de l'API : rapides, sans base de données ni réseau.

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
  // Cache partagé.
  cacheDir: '../../node_modules/.vite/apps/api',
  // Évite de charger « graphql » en double (versions CommonJS et ESM), ce que Node.js ne fait pas.
  resolve: { alias: [{ find: /^graphql$/, replacement: graphqlEntry }] },
  test: {
    // Nom affiché.
    name: 'api',
    // Exécution unique.
    watch: false,
    // Fonctions describe/it/expect globales.
    globals: true,
    // Environnement serveur.
    environment: 'node',
    // Tests unitaires uniquement.
    include: ['src/**/*.spec.ts'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
