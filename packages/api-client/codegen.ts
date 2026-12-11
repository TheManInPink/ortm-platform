// GraphQL Code Generator : produit les types TypeScript à partir du schéma publié par l'API.
// Lancé par « pnpm nx run api-client:generate », jamais à la main.
// La configuration est en TypeScript plutôt qu'en YAML : TypeScript vérifie chaque option,
// alors que le schéma JSON utilisé par l'éditeur pour codegen.yml est lui-même invalide.

// Type officiel de la configuration.
import type { CodegenConfig } from '@graphql-codegen/cli';
// Options reconnues par le module « typescript » : une faute de frappe devient une erreur.
import type { TypeScriptPluginConfig } from '@graphql-codegen/typescript';
// Options des modules qui typent les requêtes et produisent leurs documents.
import type { TypeScriptDocumentsPluginConfig } from '@graphql-codegen/typescript-operations';
import type { TypeScriptTypedDocumentNodesConfig } from '@graphql-codegen/typed-document-node';

// Réglages communs aux deux fichiers produits.
const shared = {
  // Des unions de chaînes plutôt que des « enum » TypeScript : plus simple côté React.
  enumsAsTypes: true,
  // Les dates arrivent en texte ISO 8601.
  scalars: { DateTime: 'string' },
  // Pas de préfixe « Maybe » partout : un champ facultatif vaut null.
  maybeValue: 'T | null',
  // Types en lecture seule : les fronts ne modifient pas les réponses.
  immutableTypes: true,
};

// Réglages de la génération.
const config: CodegenConfig = {
  // Schéma exporté par « pnpm contract ».
  schema: '../../apps/api/contract/schema.graphql',
  // Pas de messages superflus dans la CI.
  silent: true,
  generates: {
    // Types de tout le schéma (fichier ignoré par Git, recréé à chaque build).
    'src/generated/graphql.ts': {
      plugins: ['typescript'],
      config: shared satisfies TypeScriptPluginConfig,
    },
    // Requêtes écrites dans src/operations : chacune devient un document typé, avec le type
    // exact de sa réponse et de ses variables.
    'src/generated/operations.ts': {
      // Fichiers .graphql à lire. Une requête qui demande un champ inconnu fait échouer la
      // génération.
      documents: 'src/operations/*.graphql',
      plugins: ['typescript-operations', 'typed-document-node'],
      config: {
        ...shared,
        // Documents gardés en texte : le client les envoie tels quels, sans charger la
        // bibliothèque graphql dans le navigateur ni sur le serveur Next.js. L'option est déclarée
        // comme une énumération TypeScript, dont la valeur réelle est ce texte.
        documentMode: 'string' as NonNullable<TypeScriptTypedDocumentNodesConfig['documentMode']>,
        // Noms courts : HomeQuery plutôt que HomeQueryQuery.
        dedupeOperationSuffix: true,
      } satisfies TypeScriptDocumentsPluginConfig & TypeScriptTypedDocumentNodesConfig,
    },
  },
};

// On exporte la configuration.
export default config;
