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

## Les requêtes GraphQL du site public

Les requêtes du site sont écrites dans `src/operations/site.graphql`, avec deux fragments communs (`ArticleCard` et `CommuniqueCard`). GraphQL Code Generator les vérifie contre le schéma et produit, dans `src/generated/operations.ts`, un document typé par requête (`HomeDocument`, `ArticlesDocument`...) avec le type de son résultat (`HomeQuery`) et de ses variables (`ArticlesQueryVariables`). Une requête qui demande un champ disparu de l'API ne compile donc plus.

```ts
import { ArticleDocument, requestGraphql } from '@ortm/api-client';

// Le slug est obligatoire et le résultat est typé : data.article.title est une chaîne.
const data = await requestGraphql(ArticleDocument, {
  baseUrl: 'http://127.0.0.1:3333',
  variables: { slug: 'budget-2027-adopte' },
  // Options passées telles quelles à fetch (ici, le cache de Next.js).
  init: { next: { revalidate: 300, tags: ['articles'] } },
});
```

`requestGraphql` envoie la requête en POST sur `/graphql`, avec le nom de l'opération pour les journaux de l'API. Les variables ne sont demandées que si la requête en a. La fonction lève une `ApiRequestError` avec un code et un statut HTTP : celui de l'API pour une erreur GraphQL (`INTROUVABLE` et 404 pour un article absent, par exemple), `API_INJOIGNABLE` et 503 quand le serveur ne répond pas ou dépasse le délai (10 secondes par défaut), `REPONSE_INVALIDE` et 502 pour une réponse illisible. Les documents sont produits sous forme de texte (`documentMode: 'string'`) : le site n'a pas besoin d'embarquer la bibliothèque `graphql` pour les envoyer.

Les réponses REST ne sont pas encore décrites dans OpenAPI. Côté REST, seuls les paramètres et les corps envoyés sont typés, alors que les types GraphQL couvrent aussi les réponses.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas de commentaires, alors les explications sont ici.

| Clé                                                | À quoi elle sert                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                             | Nom du projet dans Nx : `api-client`.                                                                                                                                                                                                                                     |
| `tags`                                             | `scope:shared` : l'API et les fronts ont le droit de l'importer. `type:data` : lui-même ne dépend que du domaine.                                                                                                                                                         |
| `targets.generate`                                 | Lance `openapi-typescript`, puis `graphql-codegen` avec `codegen.ts`.                                                                                                                                                                                                     |
| `namedInputs.codegen`                              | Les sources de la génération : les deux contrats, `codegen.ts` et les requêtes de `src/operations`.                                                                                                                                                                       |
| `targets.generate.inputs`                          | `codegen`. Tant que ces fichiers ne changent pas, Nx reprend le résultat en cache.                                                                                                                                                                                        |
| `targets.build.inputs`, `targets.typecheck.inputs` | Les entrées que Nx devine pour un projet TypeScript, plus `codegen`. Les fichiers générés sont ignorés par Git, donc Nx ne les compte pas : sans `codegen`, une nouvelle requête ne changeait pas l'empreinte du build, et Nx rendait un `dist` périmé tiré de son cache. |
| `targets.generate.outputs`                         | `src/generated`, que Git ignore : les types sont recréés à chaque fois.                                                                                                                                                                                                   |
| `build`, `typecheck`, `test`, `lint`               | Chacune lance d'abord `generate`, pour ne jamais travailler sur des types périmés.                                                                                                                                                                                        |
| `targets.typecheck.dependsOn`                      | Attend aussi la fin de `build` (voir ci-dessous).                                                                                                                                                                                                                         |

`typecheck` attend la fin de `build`. Les deux tâches lancent `tsc --build` sur le même `tsconfig.lib.json`, donc elles écrivent les mêmes fichiers dans `dist`. Lancées en même temps, elles se gênent sous Windows : un fichier qu'on vient d'écrire peut rester verrouillé un instant, souvent par l'antivirus, et l'autre tâche échoue avec `EBUSY`. Une fois le build fini, `tsc` voit que le projet est à jour et n'écrit plus rien : le typecheck ne fait que vérifier. Nx met ce lien tout seul pour une bibliothèque, mais une liste `dependsOn` écrite ici remplace la sienne au lieu de la compléter : il faut donc y garder `build`.

Les `devDependencies` contiennent les outils de génération : `openapi-typescript`, `@graphql-codegen/cli` et ses greffons (`typescript` pour les types du schéma, `typescript-operations` pour ceux des requêtes, `typed-document-node` pour les documents typés). `@graphql-typed-document-node/core` y est aussi : le fichier généré n'en importe qu'un type, qui disparaît à la compilation, donc la bibliothèque livrée n'en a pas besoin.

## Configuration TypeScript

`tsconfig.json` ne compile rien lui-même. Il pointe vers `tsconfig.lib.json` pour le code et `tsconfig.spec.json` pour les tests.

`tsconfig.lib.json` a les mêmes options que celui du domaine : sources dans `src`, résultat dans `dist`, JavaScript produit (`emitDeclarationOnly: false`), vérification de la casse des imports, types de Node.js, et aucun test dans le code livré.

`tsconfig.spec.json` sert aux tests. Il ajoute les types globaux de Vitest et couvre `vitest.config.mts`, les fichiers `*.spec.ts` et `codegen.ts`. Grâce à lui, TypeScript vérifie aussi la configuration de GraphQL Code Generator : une option mal écrite devient une erreur de compilation.
