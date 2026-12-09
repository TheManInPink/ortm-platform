// Configuration ESLint du client typé.

// Règles communes du monorepo.
import baseConfig from '../../eslint.config.mjs';

// Règles propres à ce projet.
const eslintConfig = [
  // Socle commun.
  ...baseConfig,
  {
    // Vérifie que package.json déclare exactement les dépendances utilisées.
    files: ['**/*.json'],
    rules: {
      '@nx/dependency-checks': [
        'error',
        {
          // Fichiers d'outillage, absents du code livré.
          ignoredFiles: [
            '{projectRoot}/eslint.config.{js,cjs,mjs,ts,cts,mts}',
            '{projectRoot}/vitest.config.{js,ts,mjs,mts}',
            '{projectRoot}/codegen.ts',
          ],
        },
      ],
    },
    // Analyseur JSON.
    languageOptions: { parser: await import('jsonc-eslint-parser') },
  },
  {
    // Sorties de compilation.
    ignores: ['**/out-tsc'],
  },
];

// On exporte la configuration.
export default eslintConfig;
