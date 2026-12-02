// Configuration ESLint de la bibliothèque de base de données.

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
          // Utilisé uniquement par le code généré, que ESLint ignore.
          ignoredDependencies: ['@prisma/client'],
          // Outils hors production.
          ignoredFiles: [
            '{projectRoot}/eslint.config.mjs',
            '{projectRoot}/prisma.config.ts',
            '{projectRoot}/prisma/**/*',
          ],
        },
      ],
    },
    // Analyseur JSON.
    languageOptions: { parser: await import('jsonc-eslint-parser') },
  },
];

// On exporte la configuration.
export default eslintConfig;
