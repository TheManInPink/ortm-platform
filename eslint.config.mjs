// Configuration ESLint commune à tout le monorepo.

// Greffon Nx : contrôle notamment les frontières entre modules.
import nx from '@nx/eslint-plugin';

// Règle propre aux fronts : ils n'importent jamais la base, Prisma ou le client PostgreSQL.
// Chaque front l'ajoute dans son propre eslint.config.mjs. Un motif « apps/web/** » écrit ici
// ne marcherait pas : ESLint lit les motifs depuis le dossier du projet qui lance l'analyse.
export const frontendRestrictions = {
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
};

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
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/generated',
      '**/.next',
      '**/next-env.d.ts',
      '**/vitest.config.*.timestamp*',
      '**/test-output',
    ],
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
          // Cette bibliothèque a plusieurs entrées. Les fronts chargent « server » à la demande
          // (instrumentation.ts) et les autres normalement : c'est voulu, chacune est à part.
          checkDynamicDependenciesExceptions: ['^@ortm/observability(/|$)'],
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
              // Une application (API, site, back-office) n'importe que des bibliothèques,
              // jamais une autre application.
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: ['type:data', 'type:domain', 'type:ui', 'type:util'],
            },
            {
              // Les tests Playwright passent par le navigateur : ils n'importent aucun projet.
              sourceTag: 'type:e2e',
              onlyDependOnLibsWithTags: [],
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
            {
              // Les outils techniques (supervision) ne connaissent ni le métier ni les données.
              sourceTag: 'type:util',
              onlyDependOnLibsWithTags: ['type:util'],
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
