# Tests de bout en bout du back-office (`apps/admin-e2e`)

Ces tests Playwright ouvrent l'application dans un vrai navigateur (Chromium). Ils vérifient ce que les tests Vitest ne peuvent pas voir : la vraie réponse HTTP de Next.js, les en-têtes, et le passage par `proxy.ts`.

```bash
pnpm exec playwright install chromium   # une seule fois, pour télécharger le navigateur
pnpm nx e2e admin-e2e
```

Nx compile d'abord l'application. Playwright démarre ensuite deux serveurs. Le premier est une fausse API (`tools/fake-api.mjs`) sur le port 3191. Elle répond à `/api/v1/health/ready` comme la vraie, et les tests peuvent lui demander de simuler une panne. Le second est l'application compilée (`next start`) sur le port 3101, branchée sur cette fausse API. Ces ports sont propres aux tests : un `pnpm dev:admin` déjà lancé ne gêne pas.

On n'utilise pas la vraie API ici. Elle aurait besoin de PostgreSQL et de ses migrations, alors que la page n'appelle qu'une seule route. Les tests restent ainsi rapides et ne dépendent que du code du front. Les tests passent l'un après l'autre (`workers: 1`), parce qu'ils changent l'état de la fausse API.

En CI, un test qui échoue est rejoué une fois, avec une trace complète. Les rapports sont dans `test-output`, et la CI les garde sept jours quand un test échoue.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas les commentaires, alors les explications sont ici.

| Clé                     | À quoi elle sert                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `name`                  | Nom du projet dans Nx : `admin-e2e`.                                                                                      |
| `tags`                  | `scope:admin` comme l'application testée. `type:e2e` : ces tests n'importent aucun projet, ils passent par le navigateur. |
| `implicitDependencies`  | Le projet dépend de `admin` sans l'importer : si l'application change, Nx relance ces tests.                              |
| `targets.e2e.dependsOn` | Compile `admin` avant de lancer Playwright, qui démarre ensuite `next start`.                                             |
| `targets.e2e.inputs`    | Les fichiers du projet, ceux des projets dont il dépend, `tools/fake-api.mjs` et la version de Playwright.                |

La cible `e2e` elle-même est créée par le greffon `@nx/playwright` à partir de `playwright.config.mts`.

## Configuration TypeScript

`tsconfig.json` hérite des options communes. Il ajoute les types de Node.js, accepte les fichiers JavaScript (`allowJs`) et écrit ses déclarations dans `out-tsc/playwright`. Il couvre la configuration de Playwright et les fichiers de `src`, sans les configurations d'ESLint ni les rapports de `test-output`.
