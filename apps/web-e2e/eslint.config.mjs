// Configuration ESLint des tests Playwright du site public.

// Règles propres à Playwright (attentes manquantes, attentes fixes interdites...).
import playwright from 'eslint-plugin-playwright';
// Règles communes du monorepo.
import baseConfig from '../../eslint.config.mjs';

// Liste de configurations appliquées dans l'ordre.
const eslintConfig = [
  // Socle commun.
  ...baseConfig,
  // Règles recommandées par Playwright.
  playwright.configs['flat/recommended'],
  {
    // Sorties de compilation et rapports.
    ignores: ['**/out-tsc', '**/test-output'],
  },
];

// On exporte la configuration.
export default eslintConfig;
