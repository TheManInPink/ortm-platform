// Tests unitaires du client typé (aucun réseau : fetch est simulé).

// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache propre à ce projet.
  cacheDir: '../../node_modules/.vite/packages/api-client',
  test: {
    // Nom affiché.
    name: 'api-client',
    // Exécution unique.
    watch: false,
    // describe, it et expect disponibles partout.
    globals: true,
    // Environnement serveur : fetch, Request et Response existent dans Node.js.
    environment: 'node',
    // Fichiers de test.
    include: ['src/**/*.spec.ts'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
