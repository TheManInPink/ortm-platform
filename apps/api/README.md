# API (`apps/api`)

L'API NestJS de la plateforme : REST, GraphQL, tâches planifiées et file de tâches. Pour la lancer et la tester, voir le [README principal](../../README.md).

## Où trouver quoi (étape 7)

- `src/infra/storage.service.ts` : stockage local ou S3, et liens signés vers les fichiers privés.
- `src/infra/image.service.ts` : préparation des images avec sharp (taille réduite, métadonnées effacées).
- `src/infra/antivirus.service.ts` : client du démon ClamAV (commande INSTREAM).
- `src/infra/queue.service.ts` : la file de tâches pg-boss, ses trois files et leurs règles de reprise.
- `src/modules/newsletter` : l'envoi de la lettre d'information par la file.
- `src/import` : le script d'import de l'ancien site (`pnpm import:ancien-site`). Il démarre un contexte NestJS sans serveur HTTP et réutilise les services des médias et des redirections.

Les tests de bout en bout de la file (`test/files-queue.e2e-spec.ts`) utilisent un faux démon ClamAV (`test/fake-clamd.ts`) et règlent `QUEUE_POLL_SECONDS` à une heure : seules les tâches passées à `drain()` sont traitées, au moment choisi par le test.

## La supervision (étape 8)

- `src/telemetry` : OpenTelemetry. `telemetry.ts` démarre le SDK, `http.ts` trace chaque requête avec sa route (jamais son adresse complète), `background.ts` trace les tâches.
- `src/infra/error-reporter.service.ts` : envoi des erreurs à GlitchTip, avec le `requestId` et le `traceId`.
- `src/modules/web-vitals` : mesures de vitesse envoyées par le site, transformées en histogrammes.

Tout est éteint sans `SENTRY_DSN` ni `OTEL_EXPORTER_OTLP_ENDPOINT`. `test/observability.e2e-spec.ts` joue le rôle de GlitchTip et vérifie qu'un courriel, une adresse IP ou le nom d'un navigateur ne partent jamais, ni dans une erreur, ni dans une trace.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas de commentaires, alors les explications sont ici.

| Clé                 | À quoi elle sert                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`              | Nom du projet dans Nx : `api`.                                                                                                                            |
| `tags`              | `type:app` : c'est une application, elle n'importe que des bibliothèques. `scope:api` : elle n'importe que des projets de l'API ou partagés.              |
| `targets.build`     | Compile avec `tsc -b tsconfig.app.json` dans `dist`, une fois les bibliothèques compilées. Le résultat est en cache tant que les sources ne changent pas. |
| `targets.serve`     | Le mode développement : `tsc` recompile à chaque changement, et `node --watch` relance `dist/main.js` avec le `.env` de la racine.                        |
| `targets.e2e`       | Les tests de bout en bout avec Vitest, une fois les bibliothèques compilées.                                                                              |
| `targets.contract`  | Après la compilation, écrit les contrats OpenAPI et GraphQL dans le dossier `contract`.                                                                   |
| `targets.typecheck` | Attend la fin de `build` (voir ci-dessous). Seule la liste `dependsOn` est écrite ici : la commande vient de Nx.                                          |

`typecheck` attend la fin de `build`. Les deux tâches lancent `tsc --build` sur le même `tsconfig.app.json`, donc elles écrivent les mêmes fichiers dans `dist`. Lancées en même temps, elles se gênent sous Windows : un fichier qu'on vient d'écrire peut rester verrouillé un instant, souvent par l'antivirus, et l'autre tâche échoue avec `EBUSY`. Une fois le build fini, `tsc` voit que le projet est à jour et n'écrit plus rien : le typecheck ne fait que vérifier. Nx ne met pas ce lien tout seul pour l'API, parce que son `build` est écrit à la main ; c'est pour ça qu'il est ici.

## Configuration TypeScript

Les fichiers JSON n'acceptent pas de commentaires, alors leurs explications sont ici.

`tsconfig.json` ne compile rien lui-même. Il hérite des options communes (`tsconfig.base.json`) et pointe vers les deux fichiers suivants : `tsconfig.app.json` pour le code de l'application, `tsconfig.spec.json` pour les tests.

### `tsconfig.app.json`

| Option                   | À quoi elle sert                                                                |
| ------------------------ | ------------------------------------------------------------------------------- |
| `extends`                | Reprend les options communes du monorepo.                                       |
| `emitDeclarationOnly`    | `false` : l'application produit du JavaScript qu'on peut exécuter.              |
| `rootDir`, `outDir`      | Les sources sont dans `src`, le résultat va dans `dist`.                        |
| `tsBuildInfoFile`        | Cache de la compilation incrémentale.                                           |
| `sourceMap`              | Cartes de sources : les erreurs indiquent la ligne du fichier `.ts`.            |
| `types`                  | Types de Node.js et de multer (le téléversement de fichiers).                   |
| `experimentalDecorators` | Les décorateurs de NestJS (`@Controller`, `@Injectable`...).                    |
| `emitDecoratorMetadata`  | Les métadonnées de types dont NestJS a besoin pour l'injection de dépendances.  |
| `include`, `exclude`     | Tous les fichiers `.ts` de `src`, sauf les tests.                               |
| `references`             | Les bibliothèques dont l'API dépend : `packages/domain` et `packages/database`. |

### `tsconfig.spec.json`

Il sert aux tests. Il garde les mêmes réglages de décorateurs, ajoute les types globaux de Vitest (`describe`, `it`, `expect`) et écrit ses déclarations dans `out-tsc/vitest`. Il couvre les configurations de Vitest (`vitest.config.mts` et `vitest.e2e.config.mts`), les tests unitaires (`src/**/*.spec.ts`) et les tests de bout en bout du dossier `test`. Il s'appuie sur `tsconfig.app.json`.
