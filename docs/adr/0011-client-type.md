# 0011. Un client typé généré à partir des contrats

Statut : acceptée (décembre 2026)

## Contexte

Les deux fronts vont appeler l'API. Si on écrit les types à la main, ils finissent toujours par ne plus correspondre à l'API, et l'erreur n'apparaît qu'à l'exécution.

## Décision

La bibliothèque `@ortm/api-client` génère les types à chaque build, à partir des fichiers de `apps/api/contract` : `openapi-typescript` pour REST, GraphQL Code Generator pour GraphQL. Le client REST utilise `openapi-fetch`, qui ne fait qu'appeler `fetch` avec ces types.

## Conséquences

Un changement d'API que le front ne suit pas casse la compilation, ce qui est voulu. Les réponses REST ne sont pas encore décrites dans OpenAPI, donc le site public passera surtout par GraphQL, qui type aussi les réponses. `openapi-typescript` attend officiellement TypeScript 5 : il marche avec notre version 6, mais c'est un point à surveiller.
