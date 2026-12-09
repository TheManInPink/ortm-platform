// GraphQL Code Generator : produit les types TypeScript à partir du schéma publié par l'API.
// Lancé par « pnpm nx run api-client:generate », jamais à la main.
// La configuration est en TypeScript plutôt qu'en YAML : TypeScript vérifie chaque option,
// alors que le schéma JSON utilisé par l'éditeur pour codegen.yml est lui-même invalide.

// Type officiel de la configuration.
import type { CodegenConfig } from '@graphql-codegen/cli';
// Options reconnues par le module « typescript » : une faute de frappe devient une erreur.
import type { TypeScriptPluginConfig } from '@graphql-codegen/typescript';

// Réglages de la génération.
const config: CodegenConfig = {
  // Schéma exporté par « pnpm contract ».
  schema: '../../apps/api/contract/schema.graphql',
  // Pas de messages superflus dans la CI.
  silent: true,
  generates: {
    // Fichier produit (ignoré par Git, recréé à chaque build).
    'src/generated/graphql.ts': {
      plugins: ['typescript'],
      config: {
        // Des unions de chaînes plutôt que des « enum » TypeScript : plus simple côté React.
        enumsAsTypes: true,
        // Les dates arrivent en texte ISO 8601.
        scalars: { DateTime: 'string' },
        // Pas de préfixe « Maybe » partout : un champ facultatif vaut null.
        maybeValue: 'T | null',
        // Types en lecture seule : les fronts ne modifient pas les réponses.
        immutableTypes: true,
      } satisfies TypeScriptPluginConfig,
    },
  },
};

// On exporte la configuration.
export default config;
