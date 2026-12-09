# ORTM-PLATFORM

Ce dépôt contient la nouvelle plateforme numérique de l'Office de Radio et Télévision du Mali (ORTM). L'idée n'est pas de refaire un simple site d'actualités : la plateforme gère aussi la rédaction (relecture, publication), les directs YouTube et leurs replays, et les publications officielles comme les communiqués du Conseil des ministres.

Pour l'instant, le **back-end est terminé** : une API NestJS qui répond en REST et en GraphQL, avec sa base PostgreSQL. Le site public et le back-office en Next.js 16 sont la prochaine étape (voir [la feuille de route](docs/FEUILLE-DE-ROUTE.md)).

Le projet est un monorepo Nx. On utilise **uniquement pnpm**.

## Lancer le projet en local

Il faut Node.js 26 (une version 24.15 ou plus récente marche aussi), pnpm 10, et soit PostgreSQL 18 installé sur la machine, soit Docker.

```bash
pnpm install          # dépendances
pnpm env:setup        # crée le fichier .env avec des secrets aléatoires
pnpm db:start         # démarre une base PostgreSQL propre au projet, sur le port 5433
pnpm db:migrate       # crée les tables
pnpm db:seed          # rôles, régions, chaînes, catégories et compte Super-Admin
pnpm db:seed:demo     # facultatif : comptes journaliste, éditeur et admin pour les essais
pnpm dev:api          # lance l'API sur http://localhost:3333
```

Le mot de passe du Super-Admin est la valeur `SEED_ADMIN_PASSWORD` du fichier `.env`. Il faudra le changer à la première connexion.

Si vous préférez Docker, `pnpm docker:up` lance la base, les migrations et l'API dans des conteneurs, sur les ports 5434 et 3334.

Une fois l'API lancée, on peut l'explorer sans aucun front : Swagger sur http://localhost:3333/docs, GraphiQL sur http://localhost:3333/graphql (la description de chaque argument `sort` donne les tris permis), et la base avec `pnpm db:studio` ou pgAdmin (hôte `127.0.0.1`, port `5433`, utilisateur `ortm`, base `ortm_dev`, mot de passe dans `DATABASE_URL`).

## Les ports

On a choisi des ports qui n'entrent pas en conflit avec un PostgreSQL déjà installé (souvent sur 5432).

| Port         | Utilisation                                                  |
| ------------ | ------------------------------------------------------------ |
| 3000         | site public Next.js (à venir)                                |
| 3001         | back-office Next.js (à venir)                                |
| 3333         | API en développement                                         |
| 3334         | API dans Docker                                              |
| 5433         | PostgreSQL du projet (`pnpm db:start`)                       |
| 5434         | PostgreSQL dans Docker                                       |
| 5050 et 8025 | pgAdmin et Mailpit (`docker compose --profile outils up -d`) |

## Vérifier son travail

| Commande        | Ce qu'elle fait                                                      |
| --------------- | -------------------------------------------------------------------- |
| `pnpm check`    | lint, types, tests unitaires et compilation de tous les projets      |
| `pnpm test`     | tous les tests unitaires (Vitest)                                    |
| `pnpm test:e2e` | tests de bout en bout de l'API sur la base `ortm_test`               |
| `pnpm affected` | seulement les projets touchés par une modification                   |
| `pnpm postman`  | collection Postman contre l'API lancée (comptes de démo nécessaires) |
| `pnpm contract` | régénère `apps/api/contract` (OpenAPI et schéma GraphQL)             |
| `pnpm graph`    | graphe des dépendances entre projets                                 |
| `pnpm diagrams` | régénère les diagrammes UML en images                                |
| `pnpm format`   | met en forme tout le code                                            |

Ces commandes appellent des cibles Nx. Voici la liste exacte, si on veut les lancer directement (`pnpm nx run <projet>:<cible>`) :

| Projet       | Cibles                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `api`        | `build`, `serve`, `test`, `e2e`, `contract`, `lint`, `typecheck`                                         |
| `domain`     | `build`, `test`, `lint`, `typecheck`                                                                     |
| `database`   | `generate`, `build`, `migrate-deploy`, `migrate-dev`, `seed`, `seed-demo`, `studio`, `lint`, `typecheck` |
| `api-client` | `generate`, `build`, `test`, `lint`, `typecheck`                                                         |

## Comment le dépôt est organisé

```text
apps/api            l'API NestJS (REST, GraphQL, tâches planifiées)
apps/api/contract   les contrats publiés : openapi.json et schema.graphql
packages/domain     les règles métier et les schémas Zod, partagés avec les futurs fronts
packages/database   le schéma Prisma, les migrations et les données de référence
packages/api-client le client typé (REST et GraphQL) que les fronts utiliseront
postman             la collection de recette et ses environnements
images/logos        les logos vectoriels (provisoires)
tools               les scripts du projet
docs                rapport, décisions, diagrammes, procédures
```

## Les fichiers de configuration JSON

Le format JSON n'accepte pas les commentaires, et l'éditeur les signale comme des erreurs. Les fichiers `.json` du dépôt n'en ont donc aucun. On explique ici ceux de la racine. Chaque projet explique les siens dans son propre README : [API](apps/api/README.md), [domaine](packages/domain/README.md), [base de données](packages/database/README.md) et [client typé](packages/api-client/README.md). Les fichiers YAML, JavaScript et TypeScript gardent leurs commentaires à l'intérieur, comme `.prettierrc.yaml` ou `eslint.config.mjs`.

### `nx.json`

| Clé                         | À quoi elle sert                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `$schema`                   | Schéma utilisé par l'éditeur pour l'autocomplétion.                                                        |
| `defaultBase`               | Branche de référence pour `nx affected` (ici `main`).                                                      |
| `namedInputs.default`       | Tous les fichiers du projet, plus les fichiers globaux. Si l'un d'eux change, le cache n'est plus valable. |
| `namedInputs.production`    | Les mêmes fichiers, sans les tests ni la configuration d'ESLint et de Vitest.                              |
| `namedInputs.sharedGlobals` | `tsconfig.base.json` et `pnpm-workspace.yaml` : les modifier invalide le cache de tous les projets.        |
| `plugins`                   | Nx crée les tâches tout seul en lisant les fichiers de configuration (voir ci-dessous).                    |
| `analytics`                 | `false` : aucune donnée d'usage n'est envoyée à Nx.                                                        |
| `targetDefaults.test`       | Les tests attendent que les bibliothèques dont ils dépendent soient compilées.                             |
| `targetDefaults.build`      | La compilation suit l'ordre des dépendances, et son résultat est mis en cache.                             |

Les trois greffons de `plugins` :

- `@nx/js/typescript` crée les tâches `typecheck` et `build`. Le `build` d'une bibliothèque utilise son `tsconfig.lib.json`.
- `@nx/eslint/plugin` crée la tâche `lint`.
- `@nx/vitest` crée la tâche `test`, et `test-ci` pour la CI.

### `tsconfig.base.json`

Ce sont les options TypeScript communes à tous les projets. Chaque projet en hérite et ajoute les siennes.

| Option                       | À quoi elle sert                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `composite`                  | Compilation incrémentale, projet par projet (références entre projets).                                   |
| `declarationMap`             | « Aller à la définition » ouvre le fichier `.ts` et pas le `.d.ts`.                                       |
| `emitDeclarationOnly`        | Par défaut, seules les déclarations sont produites. Les projets qui produisent du JavaScript le changent. |
| `importHelpers`              | Les fonctions utilitaires viennent de `tslib` au lieu d'être recopiées dans chaque fichier.               |
| `isolatedModules`            | Chaque fichier peut être compilé seul, ce dont Vitest a besoin.                                           |
| `lib`                        | Bibliothèque standard ES2025 (par exemple `Set.symmetricDifference`).                                     |
| `module`, `moduleResolution` | `nodenext` : modules ES natifs, résolus de la même façon que Node.js.                                     |
| `noEmitOnError`              | Aucun fichier n'est produit s'il y a une erreur.                                                          |
| `noFallthroughCasesInSwitch` | Interdit un `case` qui continue dans le suivant sans `break`.                                             |
| `noImplicitOverride`         | Le mot-clé `override` est obligatoire quand on redéfinit une méthode.                                     |
| `noImplicitReturns`          | Toutes les branches d'une fonction doivent renvoyer une valeur.                                           |
| `noUnusedLocals`             | Signale les variables inutilisées.                                                                        |
| `noUncheckedIndexedAccess`   | Un accès comme `tableau[i]` peut valoir `undefined`, et TypeScript oblige à le vérifier.                  |
| `skipLibCheck`               | On ne vérifie pas les déclarations des paquets tiers.                                                     |
| `strict`                     | Toutes les vérifications strictes.                                                                        |
| `target`                     | Le JavaScript produit est en ES2024.                                                                      |
| `customConditions`           | La condition `@ortm/source` donne accès aux sources des bibliothèques du dépôt sans les compiler avant.   |
| `types`                      | Vide : chaque projet déclare lui-même ses types globaux.                                                  |

### `tsconfig.json`

Il ne compile rien lui-même. Il hérite de `tsconfig.base.json` et liste les projets pour `tsc -b` : l'API, le domaine, la base de données et le client typé. `compileOnSave` est à `false`, donc l'éditeur ne compile pas tout seul à l'enregistrement. `compilerOptions` est vide, il n'y a aucune option en plus de la base.

### `.vscode/launch.json`

Il contient une seule configuration de débogage, « Déboguer l'API ». Elle lance `pnpm exec nx serve api` avec l'inspecteur de Node.js sur le port 9229. Les messages s'affichent dans le terminal intégré. Le débogueur ne s'arrête pas dans le code interne de Node.js (`skipFiles`), et les cartes de sources font le lien entre le JavaScript de `apps/api/dist` et les fichiers `.ts`.

### `.vscode/settings.json`

Il active `json.schemaDownload.enable` pour ce projet. L'éditeur télécharge alors sur schemastore.org les schémas de `package.json` et des `tsconfig`, ce qui donne l'autocomplétion et la vérification de ces fichiers. Cursor désactive ce téléchargement par défaut, d'où le message « Unable to load schema ».

### Les `package.json`

Ils n'ont jamais eu de commentaires. Les scripts de la racine sont décrits dans « Vérifier son travail ». Le bloc `nx` du client typé est expliqué dans [son README](packages/api-client/README.md).

## Documentation

Le [rapport technique](docs/RAPPORT-TECHNIQUE.md) explique nos choix et ce qu'on a écarté. Les [décisions d'architecture](docs/adr/README.md) les reprennent une par une. On trouve aussi les [diagrammes UML et l'ERD](docs/conception/diagrammes.md), les [procédures](docs/runbooks) (déploiement, essai YouTube, sauvegardes, secrets, Git), l'[état d'avancement](docs/CONFORMITE.md), les [propositions encore ouvertes](docs/PROPOSITIONS.md) et le [rapport LaTeX](docs/rapport-latex/rapport.pdf).

## À propos des logos

Les fichiers de `images/logos` sont des versions vectorielles **provisoires**, dessinées à partir des PNG fournis. Celles des trois radios ont été créées pour le projet. Elles doivent être remplacées par les fichiers officiels de l'ORTM dès que possible.
