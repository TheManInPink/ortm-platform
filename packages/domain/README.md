# Domaine (`packages/domain`)

Les règles métier pures : le cycle éditorial, les statuts des directs, les permissions et les schémas de validation Zod. Rien ici ne dépend de la base de données ni de NestJS, ce qui permet de tout tester sans base et de réutiliser ces règles dans les fronts.

## Configuration TypeScript

Les fichiers JSON n'acceptent pas de commentaires, alors leurs explications sont ici.

`tsconfig.json` ne compile rien lui-même. Il hérite des options communes (`tsconfig.base.json`) et pointe vers `tsconfig.lib.json` pour le code et `tsconfig.spec.json` pour les tests.

### `tsconfig.lib.json`

| Option                             | À quoi elle sert                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------ |
| `extends`                          | Reprend les options communes du monorepo.                                                  |
| `rootDir`, `outDir`                | Les sources sont dans `src`, le résultat va dans `dist`.                                   |
| `tsBuildInfoFile`                  | Cache de la compilation incrémentale.                                                      |
| `emitDeclarationOnly`              | `false` : la bibliothèque produit du JavaScript, pas seulement des déclarations.           |
| `forceConsistentCasingInFileNames` | Refuse deux imports qui ne diffèrent que par la casse (Windows ne voit pas la différence). |
| `types`                            | Types de Node.js.                                                                          |
| `include`                          | Tous les fichiers `.ts` de `src`.                                                          |
| `references`                       | Vide : le domaine n'utilise aucune autre bibliothèque du dépôt.                            |
| `exclude`                          | Les tests et la configuration de Vitest ne font pas partie du code livré.                  |

### `tsconfig.spec.json`

Il sert aux tests. Il ajoute les types globaux de Vitest (`describe`, `it`, `expect`), garde la vérification de la casse et écrit ses déclarations dans `out-tsc/vitest`. Il couvre `vitest.config.mts` et les fichiers `*.spec.ts` et `*.test.ts`. Il s'appuie sur `tsconfig.lib.json`.
