// Configuration ESLint de la bibliothèque de supervision.

// Règles communes du monorepo.
import baseConfig from '../../eslint.config.mjs';

// Règles propres à ce projet.
const eslintConfig = [
  // Socle.
  ...baseConfig,
  {
    // Vérifie que package.json déclare exactement les dépendances utilisées.
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          // Outils hors production.
          ignoredFiles: ['{projectRoot}/eslint.config.mjs', '{projectRoot}/vitest.config.mts'],
        },
      ],
    },
    // Analyseur JSON.
    languageOptions: { parser: await import('jsonc-eslint-parser') },
  },
];

// On exporte la configuration.
export default eslintConfig;
