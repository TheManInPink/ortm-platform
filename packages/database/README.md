# Base de données (`packages/database`)

Le schéma Prisma, les migrations SQL, les données de référence et le client Prisma généré. Seule l'API utilise cette bibliothèque : une règle ESLint interdit aux fronts de l'importer.

## Configuration TypeScript

Les fichiers JSON n'acceptent pas de commentaires, alors leurs explications sont ici.

`tsconfig.json` ne compile rien lui-même. Il hérite des options communes (`tsconfig.base.json`) et pointe vers `tsconfig.lib.json`. Il n'y a pas de `tsconfig.spec.json`, parce que cette bibliothèque est testée à travers les tests de bout en bout de l'API.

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
