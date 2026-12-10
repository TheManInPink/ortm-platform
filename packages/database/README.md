# Base de données (`packages/database`)

Le schéma Prisma, les migrations SQL, les données de référence et le client Prisma généré. Seule l'API utilise cette bibliothèque : une règle ESLint interdit aux fronts de l'importer.

## Configuration TypeScript

Les fichiers JSON n'acceptent pas de commentaires, alors leurs explications sont ici.

`tsconfig.json` ne compile rien lui-même. Il hérite des options communes (`tsconfig.base.json`) et pointe vers `tsconfig.lib.json` et `tsconfig.prisma.json`. Il n'y a pas de `tsconfig.spec.json`, parce que cette bibliothèque est testée à travers les tests de bout en bout de l'API.

### `tsconfig.lib.json`

| Option                | À quoi elle sert                                                                    |
| --------------------- | ----------------------------------------------------------------------------------- |
| `extends`             | Reprend les options communes du monorepo.                                           |
| `rootDir`, `outDir`   | Les sources sont dans `src`, le résultat va dans `dist`.                            |
| `tsBuildInfoFile`     | Cache de la compilation incrémentale.                                               |
| `emitDeclarationOnly` | `false` : la bibliothèque produit du JavaScript.                                    |
| `types`               | Types de Node.js.                                                                   |
| `include`             | Tous les fichiers `.ts` de `src`, y compris le client Prisma généré.                |
| `references`          | `packages/domain`, parce que le peuplement de la base utilise les rôles du domaine. |

### `tsconfig.prisma.json`

Il couvre les fichiers qui ne font pas partie de la bibliothèque : `prisma.config.ts` et les scripts de `prisma` (peuplements et données de référence). Sans lui, aucun `tsconfig` ne contenait ces fichiers. L'éditeur les vérifiait alors avec les options par défaut, où TypeScript 6 ne charge plus aucun type : il signalait `Cannot find name 'node:fs'`. Avec ce fichier, ils sont aussi vérifiés par `pnpm nx typecheck database`.

| Option                      | À quoi elle sert                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `extends`                   | Reprend les options communes du monorepo.                                                    |
| `outDir`, `tsBuildInfoFile` | Les déclarations produites par la vérification vont dans `out-tsc/prisma`, ignoré par Git.   |
| `types`                     | Types de Node.js (`node:fs`, `process`, `import.meta.dirname`).                              |
| `include`                   | `prisma.config.ts` et tous les fichiers `.ts` du dossier `prisma`.                           |
| `references`                | `tsconfig.lib.json` (les scripts importent le client de `src`) et `packages/domain` (rôles). |
