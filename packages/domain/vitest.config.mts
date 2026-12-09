// Tests unitaires des règles métier (aucune base, aucun réseau).

// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache propre à ce projet.
  cacheDir: '../../node_modules/.vite/packages/domain',
  test: {
    // Nom affiché.
    name: 'domain',
    // Exécution unique.
    watch: false,
    // describe, it et expect disponibles partout.
    globals: true,
    // Environnement serveur.
    environment: 'node',
    // Fichiers de test.
    include: ['src/**/*.spec.ts'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
