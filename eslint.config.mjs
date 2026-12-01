// Configuration ESLint commune à tout le monorepo.

// Greffon Nx : contrôle notamment les frontières entre modules.
import nx from '@nx/eslint-plugin';

// Liste de configurations appliquées dans l'ordre.
const eslintConfig = [
  // Base Nx.
  ...nx.configs['flat/base'],
  // Règles TypeScript.
  ...nx.configs['flat/typescript'],
  // Règles JavaScript.
  ...nx.configs['flat/javascript'],
  {
    // Fichiers produits automatiquement : jamais analysés.
    ignores: ['**/dist', '**/out-tsc', '**/generated', '**/.next', '**/vitest.config.*.timestamp*'],
  },
  {
    // Fichiers concernés par les frontières.
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      // Interdit les dépendances qui violeraient l'architecture.
      '@nx/enforce-module-boundaries': [
        'error',
        {
          // Une bibliothèque compilable ne dépend que de bibliothèques compilables.
          enforceBuildableLibDependency: true,
          // Les fichiers de configuration peuvent importer la racine.
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          // Règles d'architecture.
          depConstraints: [
            {
              // L'API utilise le code de l'API et le code partagé.
              sourceTag: 'scope:api',
              onlyDependOnLibsWithTags: ['scope:api', 'scope:shared'],
            },
            {
              // Le site ne peut JAMAIS importer l'accès à la base de données.
              sourceTag: 'scope:web',
              onlyDependOnLibsWithTags: ['scope:web', 'scope:shared'],
            },
            {
              // Le code partagé ne dépend que du code partagé.
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
            {
              // Le domaine reste pur : il ne dépend que du domaine.
              sourceTag: 'type:domain',
              onlyDependOnLibsWithTags: ['type:domain'],
            },
            {
              // L'accès aux données ne connaît que le domaine.
              sourceTag: 'type:data-access',
              onlyDependOnLibsWithTags: ['type:domain'],
            },
          ],
        },
      ],
    },
  },
  {
    // Réglages TypeScript complémentaires.
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // Les variables préfixées par « _ » peuvent rester inutilisées.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      // Interdit « any », source d'erreurs silencieuses.
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
];

// Exporte la configuration.
export default eslintConfig;
