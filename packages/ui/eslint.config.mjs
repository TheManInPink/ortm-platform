// Configuration ESLint de la bibliothèque de composants.

// Greffon Nx : réglages React prêts à l'emploi.
import nx from '@nx/eslint-plugin';
// Règles d'accessibilité du JSX (version qui accepte ESLint 10).
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
// Règles communes du monorepo, dont les frontières entre projets.
import baseConfig from '../../eslint.config.mjs';

// Liste de configurations appliquées dans l'ordre.
const eslintConfig = [
  // Socle commun.
  ...baseConfig,
  // React : règles des hooks et des imports.
  ...nx.configs['flat/react'],
  // Accessibilité : texte alternatif, rôles ARIA, libellés...
  jsxA11y.configs.recommended,
  {
    // Sorties de compilation.
    ignores: ['**/out-tsc'],
  },
];

// On exporte la configuration.
export default eslintConfig;
