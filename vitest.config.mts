// Configuration racine de Vitest : elle regroupe les configurations de chaque projet.
// En pratique on passe par Nx (« pnpm test »), qui lance chaque projet séparément.

// Fonction de configuration.
import { defineConfig } from 'vitest/config';

// On exporte la configuration.
export default defineConfig({
  test: {
    // Chaque projet qui a un fichier vitest.config, sauf celui-ci.
    projects: ['**/vitest.config.{mjs,js,ts,mts}', '!vitest.config.{mjs,js,ts,mts}'],
  },
});
