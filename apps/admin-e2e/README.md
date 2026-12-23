# Tests de bout en bout du back-office (`apps/admin-e2e`)

Ces tests Playwright ouvrent l'application dans un vrai navigateur (Chromium). Ils vérifient ce que les tests Vitest ne peuvent pas voir : les vraies réponses HTTP de Next.js, les cookies, le passage par `proxy.ts`, et tout le parcours de rédaction et de la régie des directs sur la vraie API.

```bash
pnpm exec playwright install chromium   # une seule fois, pour télécharger le navigateur
pnpm nx e2e admin-e2e
```

Nx compile d'abord le back-office et l'API. Playwright démarre ensuite quatre serveurs et lance deux projets de tests.

## Projet « socle » : la fausse API

`src/socle.spec.ts` utilise une fausse API (`tools/fake-api.mjs`, port 3191) et l'application compilée (`next start`, port 3101). La fausse API répond à `/api/v1/health/ready` comme la vraie, et les tests peuvent lui demander de simuler une panne. C'est la même que celle du site public, qui y ajoute GraphQL et les routes du portail (voir le README de `apps/web-e2e`) : le back-office ne s'en sert pas. Ces tests vérifient la page de connexion, l'état de l'API, le renvoi vers la connexion sans session, l'identifiant de requête, l'envoi d'une erreur du navigateur au suivi des erreurs (la fausse API joue le rôle de GlitchTip) et les trois protections contre l'indexation. Ils n'ont pas besoin de base de données.

## Projet « parcours » : la vraie API

`src/parcours.spec.ts` suit le circuit complet d'un article sur la vraie API et PostgreSQL :

1. la journaliste se connecte avec un mot de passe provisoire, passe par l'écran obligatoire de changement, puis rédige un article avec une illustration. Le test vérifie l'alerte avant de quitter, puis provoque un conflit 409 avec un deuxième onglet et recharge l'article. Enfin, elle le soumet à la relecture ;
2. l'éditeur l'approuve, et ne voit pas le bouton de publication ;
3. l'administratrice est envoyée vers l'activation de la double authentification. Le test lit la clé affichée, calcule le code avec `otplib` comme le ferait une application sur téléphone, garde un code de secours, puis publie l'article ;
4. elle se reconnecte avec le code de secours, qui ne marche pas une seconde fois.

`src/regie.spec.ts` suit la régie des directs sur la même API, avec le fournisseur simulé (`LIVE_PROVIDER=fake`) : aucun appel ne part vers YouTube. Un technicien de la régie, compte « Autre personnel » qui a reçu un par un les droits `live:create` et `live:operate`, planifie un direct, affiche la clé, la copie (le test relit le presse-papiers du navigateur) puis la masque. Il lance le test privé, démarre le direct puis le termine, avec les fenêtres de confirmation. Un second direct est annulé. Un dernier test ouvre la même fiche dans deux onglets : quand l'un lance le test, l'autre affiche le nouveau statut sans être rechargé.

`src/institution.spec.ts` suit le back-office de l'étape 6. L'administratrice active une seule fois sa double authentification, puis toutes les étapes partagent la même page : un code ne peut pas servir deux fois dans la même période de 30 secondes, donc une nouvelle connexion par étape échouerait. Elle change le logo, le téléphone et le compte X du site, et le test vérifie que l'API publique renvoie bien ces valeurs. Elle crée un communiqué avec une pièce jointe PDF et le publie. Elle essaie de publier un appel d'offres sans fichier, que l'API refuse, puis ajoute le fichier. Elle crée une redirection, que l'API résout en 301, puis la supprime. Elle invite un compte et lui donne une permission jusqu'au 31 décembre 2027. Depuis l'étape 7, elle envoie aussi un numéro de la lettre d'information : la page se relit seule jusqu'à ce que le numéro soit « Envoyé », puis la page « File de tâches » montre les trois files. Pour ça, l'API du parcours fait tourner sa file de tâches (`QUEUE_WORKERS_ENABLED=true`), sans antivirus. Le journal d'audit retrouve enfin toutes ces actions, filtrées par famille puis par personne.

Le même fichier vérifie les refus de permission. Une requête forgée avec le vrai jeton anti-CSRF (lu par Playwright dans le cookie, voir `forge` dans `src/support/parcours.ts`) passe toutes les protections du BFF : c'est donc l'API qui doit refuser. Donner `role:manage` à un compte est refusé (`ELEVATION_INTERDITE`), comme suspendre le Super-Admin (`RANG_INSUFFISANT`). L'éditeur ne voit pas les liens des réglages, des comptes ni du journal, tombe sur « Accès refusé » quand il tape leur adresse, et ses requêtes forgées vers les réglages ou les redirections sont refusées. Le technicien de la régie est refusé de la même façon sur les communiqués.

D'autres tests vérifient la session : les trois cookies sont `HttpOnly`, `Secure` et `SameSite=Lax`, `document.cookie` est vide, une modification sans jeton anti-CSRF ou venue d'un autre site est refusée, un jeton d'accès disparu est renouvelé sans revenir à la connexion, et la déconnexion efface tout.

`tools/e2e-api.mjs` prépare cette vraie API. Il prend la base de `TEST_DATABASE_URL` et utilise, sur le même serveur, une base à part nommée `ortm_admin_e2e_test` : les tests de l'API (`apps/api`) peuvent ainsi tourner en même temps sur la leur. Il lance les migrations, le peuplement de référence (`prisma/seed.ts`) et le peuplement du parcours (`packages/database/prisma/seed-e2e.ts`), qui vide les contenus et crée les quatre comptes (journaliste, éditeur, administratrice et technicien de la régie). Puis il démarre l'API compilée sur le port 3192, avec la double authentification exigée des administrateurs et sans limite de débit. Le back-office branché sur elle écoute sur le port 3102. Avant le circuit, le test relance le script avec l'option `--donnees`, qui remet seulement les données à zéro : un nouvel essai en CI repart donc d'un état propre.

En local, `TEST_DATABASE_URL` vient du fichier `.env`. Si le port 5433 est pris par un autre projet, on peut viser le PostgreSQL de Docker (port 5434) en définissant la variable avant de lancer les tests.

## Réglages communs

Les tests passent l'un après l'autre (`workers: 1`), parce qu'ils changent l'état des API. En CI, un test qui échoue est rejoué une fois, avec une trace complète. Les rapports sont dans `test-output`, et la CI les garde sept jours quand un test échoue.

Les ports sont propres aux tests (3101, 3102, 3191 et 3192) : un `pnpm dev:admin` ou un `pnpm dev:api` déjà lancé ne gêne pas. Le navigateur accepte les cookies `Secure` sur `127.0.0.1` même sans HTTPS.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas les commentaires, alors les explications sont ici.

| Clé                     | À quoi elle sert                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `name`                  | Nom du projet dans Nx : `admin-e2e`.                                                                                               |
| `tags`                  | `scope:admin` comme l'application testée. `type:e2e` : ces tests n'importent aucun projet, ils passent par le navigateur.          |
| `implicitDependencies`  | Le projet dépend de `admin`, `api` et `database` sans les importer : si l'un d'eux change, Nx relance ces tests.                   |
| `targets.e2e.dependsOn` | Compile `admin` et `api` avant de lancer Playwright, qui démarre ensuite `next start` et `node apps/api/dist/main.js`.             |
| `targets.e2e.inputs`    | Les fichiers du projet, ceux des projets dont il dépend, les deux scripts de `tools`, le dossier `prisma`, Playwright et `otplib`. |

La cible `e2e` elle-même est créée par le greffon `@nx/playwright` à partir de `playwright.config.mts`.

## Configuration TypeScript

`tsconfig.json` hérite des options communes. Il ajoute les types de Node.js, accepte les fichiers JavaScript (`allowJs`) et écrit ses déclarations dans `out-tsc/playwright`. Il ajoute aussi les types du navigateur (`dom` dans `lib`) : certaines fonctions des tests tournent dans la page, par exemple pour lire `document.cookie` ou la taille d'une image. Il couvre la configuration de Playwright et les fichiers de `src`, sans les configurations d'ESLint ni les rapports de `test-output`.
