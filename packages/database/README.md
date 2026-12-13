# Base de données (`packages/database`)

Le schéma Prisma, les migrations SQL, les données de référence et le client Prisma généré. Seule l'API utilise cette bibliothèque : une règle ESLint interdit aux fronts de l'importer.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas de commentaires, alors les explications sont ici.

| Clé                      | À quoi elle sert                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                   | Nom du projet dans Nx : `database`.                                                                                                                                       |
| `tags`                   | `scope:api` : seule l'API peut l'importer. `type:data` : elle-même ne dépend que du domaine.                                                                              |
| `targets.generate`       | Lance `prisma generate`, qui écrit le client Prisma dans `src/generated`. Nx reprend le résultat en cache tant que `schema.prisma` et `prisma.config.ts` ne changent pas. |
| `targets.build`          | Génère d'abord le client, puis compile une fois les bibliothèques dont elle dépend compilées.                                                                             |
| `targets.typecheck`      | Génère le client et attend la fin de `build` (voir ci-dessous).                                                                                                           |
| `targets.migrate-deploy` | Applique les migrations qui manquent, sans en créer. C'est la commande de la CI et de la production.                                                                      |
| `targets.migrate-dev`    | Crée une migration à partir des changements du schéma, en local.                                                                                                          |
| `targets.seed`           | Insère les données de référence avec `prisma/seed.ts`.                                                                                                                    |
| `targets.seed-demo`      | Insère les comptes de démonstration avec `prisma/seed-demo.ts` et le `.env` de la racine. Le script refuse de tourner hors du poste local.                                |
| `targets.studio`         | Ouvre Prisma Studio pour regarder la base. La tâche est `continuous` : elle ne s'arrête pas seule.                                                                        |

`typecheck` attend la fin de `build`. Les deux tâches lancent `tsc --build` sur le même `tsconfig.lib.json`, donc elles écrivent les mêmes fichiers dans `dist`. Lancées en même temps, elles se gênent sous Windows : un fichier qu'on vient d'écrire peut rester verrouillé un instant, souvent par l'antivirus, et l'autre tâche échoue avec `EBUSY`. Une fois le build fini, `tsc` voit que le projet est à jour et n'écrit plus rien : le typecheck ne fait que vérifier. Nx met ce lien tout seul pour une bibliothèque, mais une liste `dependsOn` écrite ici remplace la sienne au lieu de la compléter : il faut donc y garder `build`.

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
