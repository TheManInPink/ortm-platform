# Observabilité (`packages/observability`)

Le suivi des erreurs, commun à l'API et aux deux fronts. Quand une erreur inattendue arrive, cette bibliothèque l'envoie à GlitchTip (ou à Sentry, les deux parlent le même langage), avec l'identifiant de la requête et rien qui permette de reconnaître une personne.

## Ce qui part, et ce qui ne part jamais

On ne retire pas les données personnelles d'un événement tout prêt : on aurait toujours peur d'en oublier. On fait l'inverse. `cleanEvent` reconstruit l'événement à partir d'une liste fermée, et tout le reste est jeté.

| Envoyé                                                                                 | Jamais envoyé                                                   |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Nom de l'erreur, message nettoyé, pile (fichier, fonction, ligne)                      | Adresse IP, navigateur, cookies, en-têtes, corps de la requête  |
| `requestId`, `traceId`, service, route sans ses paramètres, code et statut de l'erreur | Identité ou courriel de la personne, texte tapé, adresse exacte |
| Environnement et version déployée                                                      | Variables locales, variables d'environnement, extraits de code  |

Le message est nettoyé par `scrubText` : courriels, jetons, mots de passe dans une adresse, numéros longs et adresses IP sont remplacés par `[courriel]`, `[jeton]`, etc. La limite est honnête à dire : un nom propre écrit dans un message ne se reconnaît pas. Les messages de nos erreurs ne doivent donc jamais contenir de donnée personnelle.

## Les trois entrées

`@ortm/observability` contient les fonctions pures (nettoyage, lecture d'un rapport). `@ortm/observability/server` crée le client pour Node.js. `@ortm/observability/browser` est chargé par les pages : il ne contient aucun SDK et n'ajoute qu'environ 1 Ko. Il envoie l'erreur au serveur du front, qui la transmet : l'adresse de GlitchTip n'est jamais dans la page.

Sans `SENTRY_DSN`, rien n'est envoyé.

## Configuration

Les fichiers JSON n'acceptent pas de commentaires, alors leurs explications sont ici.

Dans `package.json`, `exports` déclare les trois entrées. La condition `@ortm/source` donne les sources aux outils du dépôt, et les autres donnent le JavaScript compilé dans `dist`. Les tags Nx sont `scope:shared` (utilisable partout) et `type:util` : une bibliothèque de ce type ne peut dépendre que d'une autre du même type.

`tsconfig.json` ne compile rien lui-même : il pointe vers `tsconfig.lib.json` (le code) et `tsconfig.spec.json` (les tests). Les options sont celles de [`packages/domain`](../domain/README.md), avec une différence dans `tsconfig.lib.json` : `lib` ajoute `dom`, parce que `browser.ts` utilise `window` et `sendBeacon`.
