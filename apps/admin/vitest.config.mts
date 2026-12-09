// Tests unitaires du back-office (Vitest et React Testing Library).

// Transformation du JSX pour les tests.
import react from '@vitejs/plugin-react';
// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// On exporte la configuration.
export default defineConfig(() => ({
  // Racine du projet.
  root: import.meta.dirname,
  // Cache propre à ce projet.
  cacheDir: '../../node_modules/.vite/apps/admin',
  // Prise en charge de React.
  plugins: [react()],
  test: {
    // Nom affiché.
    name: 'admin',
    // Exécution unique.
    watch: false,
    // describe, it, expect et vi disponibles partout.
    globals: true,
    // Faux navigateur pour afficher les composants.
    environment: 'jsdom',
    // Vérifications du DOM ajoutées à « expect ».
    setupFiles: ['./vitest.setup.ts'],
    // Fichiers de test, à côté du code testé.
    include: ['src/**/*.spec.{ts,tsx}'],
    // Rapport standard.
    reporters: ['default'],
    // Couverture.
    coverage: { reportsDirectory: './test-output/vitest/coverage', provider: 'v8' as const },
  },
}));
