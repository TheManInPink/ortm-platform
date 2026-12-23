# ORTM-PLATFORM

Ce dépôt contient la nouvelle plateforme numérique de l'Office de Radio et Télévision du Mali (ORTM). L'idée n'est pas de refaire un simple site d'actualités : la plateforme gère aussi la rédaction (relecture, publication), les directs YouTube et leurs replays, et les publications officielles comme les communiqués du Conseil des ministres.

Le **back-end est terminé** : une API NestJS qui répond en REST et en GraphQL, avec sa base PostgreSQL. Les deux fronts en Next.js 16 existent aussi. Le back-office permet déjà tout le circuit d'un article : connexion, écrans obligatoires du compte, rédaction, relecture et publication (voir [son README](apps/admin/README.md)). Le site public a son accueil (directs, journaux du jour, articles à la une), ses listes d'articles avec filtres, ses pages d'articles, de rubriques, de régions et de communiqués. Depuis l'étape 5, il a aussi les journaux télévisés, les émissions de chaque chaîne, les radios en direct, la rubrique Sport et les directs, dont la page devient celle du replay. Ses lecteurs ne démarrent jamais seuls. Ses pages sont mises en cache et se rafraîchissent dès que l'API annonce une publication (voir [son README](apps/web/README.md)). Le back-office a aussi sa régie des directs. Depuis l'étape 6, le site a les pages de la Direction générale (appels d'offres, tarifs, anciens directeurs généraux) et celle de chaque communiqué, et le back-office gère les communiqués, les documents de la Direction, les réglages du site, les comptes et leurs permissions, les redirections, et montre le journal d'audit. Depuis l'étape 7, les fichiers peuvent aller dans un stockage S3 (Cloudflare R2, ou Garage auto-hébergé) avec des liens signés pour les fichiers privés, les photos sont réduites et perdent leur position GPS, les documents passent par l'antivirus ClamAV avant de pouvoir être publiés, la lettre d'information part par une file de tâches (pg-boss) avec nouvelles tentatives et suivi, et un script reprend les articles de l'ancien site ortm.ml. Depuis l'étape 8, les erreurs sont suivies dans GlitchTip sans donnée personnelle, l'API envoie ses traces et ses mesures avec OpenTelemetry, Uptime Kuma prévient en cas de panne, et la base est sauvegardée chaque nuit, chiffrée, avec une restauration essayée pour de vrai. La suite est dans [la feuille de route](docs/FEUILLE-DE-ROUTE.md).

Le projet est un monorepo Nx. On utilise **uniquement pnpm**.

## Lancer le projet en local

Il faut Node.js 26 (une version 24.15 ou plus récente marche aussi), pnpm 10, et soit PostgreSQL 18 installé sur la machine, soit Docker.

```bash
pnpm install          # dépendances
pnpm env:setup        # crée le fichier .env avec des secrets aléatoires
pnpm db:start         # démarre une base PostgreSQL propre au projet, sur le port 5433
pnpm db:migrate       # crée les tables
pnpm db:seed          # rôles, régions, chaînes, catégories et compte Super-Admin
pnpm db:seed:demo     # facultatif : comptes journaliste, éditeur et admin pour les essais du back-office
pnpm dev:api          # lance l'API sur http://localhost:3333
pnpm dev:web          # site public sur http://localhost:3000 (dans un autre terminal)
pnpm dev:admin        # back-office sur http://localhost:3001 (dans un autre terminal)
```

Le mot de passe du Super-Admin est la valeur `SEED_ADMIN_PASSWORD` du fichier `.env`. Il faudra le changer à la première connexion.

Les deux fronts appellent l'API depuis leur serveur, à l'adresse `API_URL` du fichier `.env` (`http://localhost:3333` par défaut). Le navigateur ne parle jamais directement à l'API, sauf pour télécharger une pièce jointe ou afficher une image (`PUBLIC_API_URL`). Après chaque publication, l'API prévient le site par `POST /api/revalidate`, avec le secret `REVALIDATE_SECRET` que les deux partagent. Un fichier `.env` créé avant l'étape 4 n'a pas ce secret : ajoutez une ligne `REVALIDATE_SECRET=` avec au moins 32 caractères aléatoires, sinon le site se rafraîchit seulement toutes les cinq minutes.

Si vous préférez Docker, `pnpm docker:up` lance la base, les migrations et l'API dans des conteneurs, sur les ports 5434 et 3334. `pnpm docker:fronts` ajoute le site et le back-office (profil `fronts`), sur les ports 3010 et 3011. `pnpm docker:down` arrête tout.

Une fois l'API lancée, on peut l'explorer sans aucun front : Swagger sur http://localhost:3333/docs, GraphiQL sur http://localhost:3333/graphql (la description de chaque argument `sort` donne les tris permis), et la base avec `pnpm db:studio` ou pgAdmin (hôte `127.0.0.1`, port `5433`, utilisateur `ortm`, base `ortm_dev`, mot de passe dans `DATABASE_URL`).

## Fichiers, file de tâches et import

Par défaut, en local, les fichiers vont sur le disque (`.local/storage`), sans antivirus, et la file de tâches tourne dans l'API. On peut essayer les vrais services avec Docker :

```bash
docker compose --profile stockage up -d    # Garage, stockage compatible S3, sur le port 3900
pnpm stockage:init                         # crée le compartiment et la clé, puis affiche les lignes pour .env
docker compose --profile antivirus up -d   # ClamAV sur le port 3310 (premier démarrage lent)
```

Pour Garage, il faut `GARAGE_RPC_SECRET` dans `.env` (64 caractères hexadécimaux). Un fichier `.env` créé avant l'étape 7 ne l'a pas : ajoutez la sortie de `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Pour ClamAV, mettez `ANTIVIRUS_DRIVER=clamav` : chaque document téléversé est alors analysé, et ne peut pas être publié tant que l'analyse n'est pas finie. En ligne, on utilise Cloudflare R2 (voir l'[ADR 0014](docs/adr/0014-stockage-s3-r2-et-garage.md)). MinIO n'est pas proposé : son édition libre n'est plus maintenue.

La file de tâches (pg-boss) garde ses tâches dans le schéma `pgboss` de la même base PostgreSQL, sans Redis. Le back-office montre son état dans « File de tâches », et permet de relancer une tâche abandonnée. La lettre d'information s'envoie depuis la page « Lettre d'information ».

Pour reprendre les articles de l'ancien site, il faut d'abord un fichier d'export JSON (son format est dans le [guide d'import](docs/runbooks/import-ancien-site.md)) :

```bash
pnpm import:ancien-site --source export.json --dry-run          # affiche ce qui serait fait, sans rien écrire
pnpm import:ancien-site --source export.json --auteur redaction # import réel avec un compte existant, relançable sans doublon
```

Chaque ancien article devient un article publié, et son ancienne adresse redirige vers la nouvelle. Les problèmes vont dans un journal `.local/import/journal-<date>.jsonl`.

## Supervision et sauvegardes

Tout est éteint par défaut. Chaque outil a son profil Docker, et on les lance un par un :

```bash
docker compose --profile erreurs up -d       # GlitchTip : les erreurs de l'API et des deux fronts
docker compose --profile traces up -d        # Grafana et OpenTelemetry : traces et mesures
docker compose --profile supervision up -d   # Uptime Kuma : sondes et alertes par courriel
pnpm supervision:init                        # crée son compte, ses sondes et son courriel d'alerte
```

Un `.env` créé avant l'étape 8 n'a pas ces réglages. Ajoutez ceux de `.env.example` dont vous avez besoin (`SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `KUMA_*`, `BACKUP_*`...).

Deux scripts prouvent que tout marche, dans des conteneurs jetables qui ne touchent pas à votre base. `pnpm sauvegarde:essai` sauvegarde une base, la chiffre, l'envoie dans un stockage S3, la restaure ailleurs et compare chaque table. `pnpm supervision:essai` coupe vraiment la base et le site, et attend les courriels d'alerte.

Les procédures : [supervision et alertes](docs/runbooks/supervision-et-alertes.md), [sauvegarde et restauration](docs/runbooks/sauvegarde-restauration.md).

## Les ports

On a choisi des ports qui n'entrent pas en conflit avec un PostgreSQL déjà installé (souvent sur 5432).

| Port         | Utilisation                                                        |
| ------------ | ------------------------------------------------------------------ |
| 3000         | site public Next.js (`pnpm dev:web`)                               |
| 3001         | back-office Next.js (`pnpm dev:admin`)                             |
| 3010 et 3011 | site public et back-office dans Docker                             |
| 3100 et 3101 | site public et back-office pendant les tests Playwright            |
| 3102         | back-office branché sur la vraie API (parcours Playwright)         |
| 3190 et 3191 | fausse API des tests Playwright                                    |
| 3192         | vraie API du parcours Playwright du back-office                    |
| 3333         | API en développement                                               |
| 3334         | API dans Docker                                                    |
| 5433         | PostgreSQL du projet (`pnpm db:start`)                             |
| 5434         | PostgreSQL dans Docker                                             |
| 5050 et 8025 | pgAdmin et Mailpit (`docker compose --profile outils up -d`)       |
| 3012         | Uptime Kuma (`docker compose --profile supervision up -d`)         |
| 8000         | GlitchTip (`docker compose --profile erreurs up -d`)               |
| 3013 et 4318 | Grafana et OpenTelemetry (`docker compose --profile traces up -d`) |
| 3900         | Garage, stockage S3 (`docker compose --profile stockage up -d`)    |
| 3310         | ClamAV (`docker compose --profile antivirus up -d`)                |

## Vérifier son travail

| Commande                  | Ce qu'elle fait                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`              | lint, types, tests unitaires et compilation de tous les projets                                                                               |
| `pnpm test`               | tous les tests unitaires (Vitest)                                                                                                             |
| `pnpm test:e2e`           | tests de bout en bout : l'API sur la base `ortm_test`, les fronts dans Chromium (le back-office sur la vraie API, base `ortm_admin_e2e_test`) |
| `pnpm affected`           | seulement les projets touchés par une modification                                                                                            |
| `pnpm postman`            | collection Postman contre l'API lancée (comptes de démo nécessaires)                                                                          |
| `pnpm contract`           | régénère `apps/api/contract` (OpenAPI et schéma GraphQL)                                                                                      |
| `pnpm import:ancien-site` | importe les articles de l'ancien site depuis un export JSON (`--dry-run` pour un essai à blanc)                                               |
| `pnpm stockage:init`      | prépare le Garage local : compartiments des médias et des sauvegardes, avec une clé chacun                                                    |
| `pnpm supervision:init`   | règle Uptime Kuma : compte, courriel d'alerte et trois sondes                                                                                 |
| `pnpm supervision:essai`  | essai des alertes avec de vraies pannes, dans des conteneurs jetables                                                                         |
| `pnpm sauvegarde:essai`   | essai chronométré de la sauvegarde et de la restauration                                                                                      |
| `pnpm graph`              | graphe des dépendances entre projets                                                                                                          |
| `pnpm diagrams`           | régénère les diagrammes UML en images                                                                                                         |
| `pnpm format`             | met en forme tout le code                                                                                                                     |

Avant le premier `pnpm test:e2e`, il faut télécharger une fois le navigateur de Playwright : `pnpm exec playwright install chromium`.

Ces commandes appellent des cibles Nx. Voici la liste exacte, si on veut les lancer directement (`pnpm nx run <projet>:<cible>`) :

| Projet          | Cibles                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| `api`           | `build`, `serve`, `test`, `e2e`, `contract`, `lint`, `typecheck`                                         |
| `domain`        | `build`, `test`, `lint`, `typecheck`                                                                     |
| `database`      | `generate`, `build`, `migrate-deploy`, `migrate-dev`, `seed`, `seed-demo`, `studio`, `lint`, `typecheck` |
| `api-client`    | `generate`, `build`, `test`, `lint`, `typecheck`                                                         |
| `web`           | `dev`, `build`, `start`, `test`, `lint`, `typecheck`                                                     |
| `admin`         | `dev`, `build`, `start`, `test`, `lint`, `typecheck`                                                     |
| `web-e2e`       | `e2e`, `lint`, `typecheck`                                                                               |
| `admin-e2e`     | `e2e`, `lint`, `typecheck`                                                                               |
| `observability` | `build`, `test`, `lint`, `typecheck`                                                                     |
| `ui`            | `test`, `lint`, `typecheck`                                                                              |

## Comment le dépôt est organisé

```text
apps/api            l'API NestJS (REST, GraphQL, tâches planifiées, file de tâches, script d'import)
apps/api/contract   les contrats publiés : openapi.json et schema.graphql
apps/web            le site public Next.js
apps/admin          le back-office Next.js, jamais indexé
apps/web-e2e        les tests Playwright du site public
apps/admin-e2e      les tests Playwright du back-office
packages/domain     les règles métier et les schémas Zod, partagés avec les fronts
packages/database   le schéma Prisma, les migrations et les données de référence
packages/api-client le client typé (REST et GraphQL) des fronts
packages/observability le suivi des erreurs, sans donnée personnelle (API et fronts)
packages/ui         le thème Tailwind aux couleurs de l'ORTM et les composants communs
postman             la collection de recette et ses environnements
images/logos        les logos vectoriels (provisoires)
tools               les scripts du projet
docs                rapport, décisions, diagrammes, procédures
```

## Les fichiers de configuration JSON

Le format JSON n'accepte pas les commentaires, et l'éditeur les signale comme des erreurs. Les fichiers `.json` du dépôt n'en ont donc aucun. On explique ici ceux de la racine. Chaque projet explique les siens dans son propre README : [API](apps/api/README.md), [site public](apps/web/README.md), [back-office](apps/admin/README.md), [tests du site](apps/web-e2e/README.md), [tests du back-office](apps/admin-e2e/README.md), [domaine](packages/domain/README.md), [base de données](packages/database/README.md), [client typé](packages/api-client/README.md) et [composants](packages/ui/README.md). Les fichiers YAML, JavaScript et TypeScript gardent leurs commentaires à l'intérieur, comme `.prettierrc.yaml` ou `eslint.config.mjs`.

### `nx.json`

| Clé                         | À quoi elle sert                                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `$schema`                   | Schéma utilisé par l'éditeur pour l'autocomplétion.                                                        |
| `defaultBase`               | Branche de référence pour `nx affected` (ici `main`).                                                      |
| `namedInputs.default`       | Tous les fichiers du projet, plus les fichiers globaux. Si l'un d'eux change, le cache n'est plus valable. |
| `namedInputs.production`    | Les mêmes fichiers, sans les tests ni la configuration d'ESLint et de Vitest (`vitest.setup.ts` compris).  |
| `namedInputs.sharedGlobals` | `tsconfig.base.json` et `pnpm-workspace.yaml` : les modifier invalide le cache de tous les projets.        |
| `plugins`                   | Nx crée les tâches tout seul en lisant les fichiers de configuration (voir ci-dessous).                    |
| `analytics`                 | `false` : aucune donnée d'usage n'est envoyée à Nx.                                                        |
| `targetDefaults.test`       | Les tests attendent que les bibliothèques dont ils dépendent soient compilées.                             |
| `targetDefaults.build`      | La compilation suit l'ordre des dépendances, et son résultat est mis en cache.                             |
| `generators`                | Réglages par défaut des générateurs : CSS et ESLint pour `@nx/next`, Vitest pour `@nx/react`.              |

Les cinq greffons de `plugins` :

- `@nx/js/typescript` crée les tâches `typecheck` et `build`. Le `build` d'une bibliothèque utilise son `tsconfig.lib.json`. Pour une bibliothèque, il fait aussi attendre `typecheck` jusqu'à la fin de `build`, parce que les deux écrivent dans `dist`. Un projet qui écrit sa propre liste `dependsOn` pour `typecheck` remplace celle de Nx : il doit y remettre `build`, comme `api-client`, `database` et l'API.
- `@nx/eslint/plugin` crée la tâche `lint`.
- `@nx/vitest` crée la tâche `test`, et `test-ci` pour la CI.
- `@nx/next/plugin` crée les tâches `dev`, `build` et `start` des applications Next.js, en lisant leur `next.config.ts`.
- `@nx/playwright/plugin` crée la tâche `e2e` des projets de tests Playwright, en lisant leur `playwright.config.mts`.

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

Il ne compile rien lui-même. Il hérite de `tsconfig.base.json` et liste tous les projets TypeScript du dépôt : l'API, les deux fronts et leurs tests Playwright, le domaine, la base de données, le client typé, le suivi des erreurs et les composants. C'est Nx qui tient cette liste à jour (`pnpm nx sync`), et la CI échoue si elle n'est plus juste. `compileOnSave` est à `false`, donc l'éditeur ne compile pas tout seul à l'enregistrement. `compilerOptions` est vide, il n'y a aucune option en plus de la base.

### `.vscode/launch.json`

Il contient une seule configuration de débogage, « Déboguer l'API ». Elle lance `pnpm exec nx serve api` avec l'inspecteur de Node.js sur le port 9229. Les messages s'affichent dans le terminal intégré. Le débogueur ne s'arrête pas dans le code interne de Node.js (`skipFiles`), et les cartes de sources font le lien entre le JavaScript de `apps/api/dist` et les fichiers `.ts`.

### `.vscode/extensions.json`

Il recommande trois extensions à l'ouverture du projet : Playwright (lancer et déboguer les tests de bout en bout), Prettier (mise en forme) et Tailwind CSS (autocomplétion des classes, dont celles du thème de l'ORTM). Cursor les propose aussi.

### `.vscode/settings.json`

Il active `json.schemaDownload.enable` pour ce projet. L'éditeur télécharge alors sur schemastore.org les schémas de `package.json` et des `tsconfig`, ce qui donne l'autocomplétion et la vérification de ces fichiers. Cursor désactive ce téléchargement par défaut, d'où le message « Unable to load schema ».

`css.customData` donne à l'analyseur CSS de l'éditeur la liste des directives de Tailwind, rangée dans `.vscode/tailwind.css-data.json` (voir plus bas). Sans elle, il souligne `@theme` et `@source` avec le message « Unknown at rule ». Le chemin part de la racine du dépôt : il faut donc ouvrir le dépôt entier dans l'éditeur, pas seulement `apps/web`.

### `.vscode/tailwind.css-data.json`

L'analyseur CSS intégré à VS Code et à Cursor ne connaît que les règles du CSS standard. Les directives de Tailwind CSS 4 (`@theme`, `@source`, `@utility`, `@variant`, `@custom-variant`, `@slot`, `@apply`, `@reference`, `@config`, `@plugin` et l'ancienne `@tailwind`) n'en font pas partie : il les signalait comme des fautes, alors que le build les comprend. Ce fichier les déclare, au format « custom data » de l'éditeur (`version` 1.1, liste `atDirectives`). Chaque entrée a un nom, une phrase d'aide affichée au survol et un lien vers la documentation de Tailwind.

On garde la vérification du CSS : une directive mal écrite, comme `@themee`, est toujours signalée. Cette solution ne dépend d'aucune extension. Si l'extension Tailwind CSS recommandée est installée, elle ajoute l'autocomplétion des classes, mais l'avertissement disparaît aussi sans elle. Après une mise à jour de Tailwind qui ajoute une directive, il suffit d'ajouter une entrée ici. Si l'avertissement reste affiché, rechargez la fenêtre de l'éditeur (« Developer: Reload Window »).

### Les `package.json`

Ils n'ont jamais eu de commentaires. Les scripts de la racine sont décrits dans « Lancer le projet en local » et « Vérifier son travail ». Next.js, React et React DOM sont déclarés deux fois. Chaque front les met dans ses `dependencies`, parce qu'il en a besoin pour tourner. La racine les met dans ses `devDependencies`, parce que les outils lancés depuis la racine (Vitest, Testing Library, le greffon Nx de Next.js) doivent les trouver. pnpm installe la même version aux deux endroits. La racine déclare aussi `@axe-core/playwright`, qui passe les pages du site dans axe pendant les tests de bout en bout, et `graphql`, avec lequel la fausse API de ces tests (`tools/fake-api.mjs`) exécute les requêtes du site sur le contrat de l'API. Il ne faut pas mettre Next.js et React dans les `dependencies` de la racine : `pnpm deploy` les ajouterait à l'image Docker de l'API, qui passerait de 970 Mo à 1,5 Go. Le bloc `nx` de chaque projet est expliqué dans son README.

## Documentation

Le [rapport technique](docs/RAPPORT-TECHNIQUE.md) explique nos choix et ce qu'on a écarté. Les [décisions d'architecture](docs/adr/README.md) les reprennent une par une. On trouve aussi les [diagrammes UML et l'ERD](docs/conception/diagrammes.md), les [procédures](docs/runbooks) (déploiement, essai YouTube, supervision, sauvegardes, secrets, Git), l'[état d'avancement](docs/CONFORMITE.md), les [propositions encore ouvertes](docs/PROPOSITIONS.md) et le [rapport LaTeX](docs/rapport-latex/rapport.pdf).

## À propos des logos

Les fichiers de `images/logos` sont des versions vectorielles **provisoires**, dessinées à partir des PNG fournis. Celles des trois radios ont été créées pour le projet. Elles doivent être remplacées par les fichiers officiels de l'ORTM dès que possible.
