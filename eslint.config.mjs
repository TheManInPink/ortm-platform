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
              // L'API utilise son propre code et le code partagé.
              sourceTag: 'scope:api',
              onlyDependOnLibsWithTags: ['scope:api', 'scope:shared'],
            },
            {
              // Le site public ne voit jamais le code de l'API ni celui de l'administration.
              sourceTag: 'scope:web',
              onlyDependOnLibsWithTags: ['scope:web', 'scope:shared'],
            },
            {
              // Le back-office est séparé du site public pour la même raison.
              sourceTag: 'scope:admin',
              onlyDependOnLibsWithTags: ['scope:admin', 'scope:shared'],
            },
            {
              // Le code partagé ne dépend que du code partagé.
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
            {
              // Le domaine reste pur : aucune base, aucun cadriciel.
              sourceTag: 'type:domain',
              onlyDependOnLibsWithTags: ['type:domain'],
            },
            {
              // L'accès aux données (Prisma) ne connaît que le domaine.
              sourceTag: 'type:data',
              onlyDependOnLibsWithTags: ['type:domain'],
            },
            {
              // Les composants d'interface ne touchent ni la base ni les secrets.
              sourceTag: 'type:ui',
              onlyDependOnLibsWithTags: ['type:ui', 'type:domain'],
            },
          ],
          // Paquets interdits partout, sauf dans l'API : les fronts ne doivent jamais embarquer
          // la base de données, Prisma ou un accès aux secrets du serveur.
        },
      ],
    },
  },
  {
    // Fronts : interdiction d'importer la base, Prisma ou le client PostgreSQL.
    files: ['apps/web/**/*', 'apps/admin/**/*'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@ortm/database', '@prisma/*', 'prisma', 'pg'],
              message: 'Un front passe toujours par l’API, jamais directement par la base.',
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

// On exporte la configuration.
export default eslintConfig;
