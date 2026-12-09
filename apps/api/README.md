# API (`apps/api`)

L'API NestJS de la plateforme : REST, GraphQL et tâches planifiées. Pour la lancer et la tester, voir le [README principal](../../README.md).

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
