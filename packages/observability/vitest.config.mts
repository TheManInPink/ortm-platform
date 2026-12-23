// Tests unitaires de la supervision (le seul réseau utilisé est un faux GlitchTip local).

// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache propre à ce projet.
  cacheDir: '../../node_modules/.vite/packages/observability',
  test: {
    // Nom affiché.
    name: 'observability',
    // Exécution unique.
    watch: false,
    // describe, it et expect disponibles partout.
    globals: true,
    // Environnement serveur (browser.spec.ts imite le peu de navigateur dont il a besoin).
    environment: 'node',
    // Fichiers de test.
    include: ['src/**/*.spec.ts'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
