# Client typé (`packages/api-client`)

Le client que les fronts utiliseront pour appeler l'API. Ses types sont générés à partir des contrats publiés dans `apps/api/contract` : `openapi-typescript` pour REST et GraphQL Code Generator pour GraphQL. Si l'API change sans que le front suive, c'est la compilation du front qui échoue.

```ts
import { createApiClient, type Gql, type Sorts } from '@ortm/api-client';

// Client REST : la route, les paramètres et le tri sont vérifiés par TypeScript.
const api = createApiClient({ baseUrl: 'http://127.0.0.1:3333' });
const { data, error } = await api.GET('/api/v1/articles', {
  params: { query: { sort: 'recent' } },
});

// Types GraphQL, pour typer les réponses des requêtes.
type Article = Gql.Article;

// Tri d'une requête GraphQL : le schéma le déclare comme texte, Sorts donne la vraie liste.
const variables: Gql.QueryArticlesArgs = { sort: 'titre' satisfies Sorts['articles'] };
```

Le type `Sorts` existe parce que GraphQL Code Generator ne recopie pas les descriptions des arguments. Dans le schéma GraphQL, `sort` est un simple texte dont la description donne les valeurs permises. L'API applique la même liste qu'en REST, alors on lit cette liste dans le contrat OpenAPI.

La fonction `checkApiHealth(client)` demande à l'API si elle est prête (`/api/v1/health/ready`, base de données comprise) et renvoie `'ok'` ou `'unavailable'`. Elle ne lève jamais d'erreur : un serveur éteint, un délai dépassé (3 secondes par défaut) ou une réponse 503 donnent tous `'unavailable'`. On peut lui passer un identifiant de requête, envoyé dans l'en-tête `x-request-id` pour que l'API l'écrive dans son journal. Le site public et le back-office s'en servent sur leur page d'accueil.

Les réponses REST ne sont pas encore décrites dans OpenAPI. Côté REST, seuls les paramètres et les corps envoyés sont typés, alors que les types GraphQL couvrent aussi les réponses.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas de commentaires, alors les explications sont ici.

| Clé                                  | À quoi elle sert                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `name`                               | Nom du projet dans Nx : `api-client`.                                                                             |
| `tags`                               | `scope:shared` : l'API et les fronts ont le droit de l'importer. `type:data` : lui-même ne dépend que du domaine. |
| `targets.generate`                   | Lance `openapi-typescript`, puis `graphql-codegen` avec `codegen.ts`.                                             |
| `targets.generate.inputs`            | Les deux contrats et `codegen.ts`. Tant qu'ils ne changent pas, Nx reprend le résultat en cache.                  |
| `targets.generate.outputs`           | `src/generated`, que Git ignore : les types sont recréés à chaque fois.                                           |
| `build`, `typecheck`, `test`, `lint` | Chacune lance d'abord `generate`, pour ne jamais travailler sur des types périmés.                                |

## Configuration TypeScript

`tsconfig.json` ne compile rien lui-même. Il pointe vers `tsconfig.lib.json` pour le code et `tsconfig.spec.json` pour les tests.

`tsconfig.lib.json` a les mêmes options que celui du domaine : sources dans `src`, résultat dans `dist`, JavaScript produit (`emitDeclarationOnly: false`), vérification de la casse des imports, types de Node.js, et aucun test dans le code livré.

`tsconfig.spec.json` sert aux tests. Il ajoute les types globaux de Vitest et couvre `vitest.config.mts`, les fichiers `*.spec.ts` et `codegen.ts`. Grâce à lui, TypeScript vérifie aussi la configuration de GraphQL Code Generator : une option mal écrite devient une erreur de compilation.
