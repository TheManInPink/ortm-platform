# Site public (`apps/web`)

Le site que verront les visiteurs, en Next.js 16 avec l'App Router. Pour l'instant, il n'a qu'une page d'accueil minimale qui appelle l'API (`/api/v1/health/ready`) et affiche si elle répond. Le vrai portail arrive à l'étape 4 de la [feuille de route](../../docs/FEUILLE-DE-ROUTE.md).

```bash
pnpm dev:api    # l'API sur http://localhost:3333
pnpm dev:web    # le site sur http://localhost:3000
```

Le serveur Next.js appelle l'API à l'adresse `API_URL` (par défaut `http://localhost:3333`). Cette variable n'a pas le préfixe `NEXT_PUBLIC_`, donc elle n'est jamais envoyée au navigateur. Nx lit le fichier `.env` de la racine pour chaque tâche, alors c'est là qu'on la change.

## Comment c'est organisé

`src/app/layout.tsx` est la mise en page commune : langue française, lien « Aller au contenu », bande aux trois couleurs du logo. `src/app/page.tsx` est la page d'accueil, un composant serveur qui appelle l'API à chaque visite. `src/lib/api.ts` crée le client typé de `@ortm/api-client` avec la bonne adresse. `src/app/icon.svg` est l'icône de l'onglet, copiée de `images/logos/ortm-icone.svg`.

`src/proxy.ts` remplace l'ancien `middleware.ts` (Next.js 16 l'a renommé). Il s'exécute avant chaque page et crée un identifiant de requête (`x-request-id`). La page le transmet à l'API, qui l'écrit dans son journal. On peut donc relier une visite du site à ce qu'a fait l'API. L'identifiant envoyé par le navigateur est toujours remplacé, pour qu'on ne puisse pas glisser de fausses valeurs dans nos journaux. À l'étape 4, c'est aussi là que viendront les redirections 301 de l'ancien site.

`next.config.ts` ajoute des en-têtes de sécurité à toutes les réponses (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`). La politique de sécurité du contenu (CSP) viendra à l'étape 9. Il demande aussi à Next.js de compiler `@ortm/ui`, livrée en TypeScript. La sortie `standalone` n'est activée que dans l'image Docker (`NEXT_OUTPUT=standalone`) : sous Windows, ses liens symboliques demandent des droits d'administrateur, et Nx n'arrive pas à les mettre en cache.

Les styles passent par Tailwind CSS 4. `postcss.config.mjs` branche Tailwind, et `src/app/global.css` importe Tailwind puis le thème commun de `@ortm/ui`.

## Les tests

`pnpm nx test web` lance les tests Vitest avec React Testing Library. Ils affichent la page d'accueil avec une API simulée qui répond, puis qui est en panne, et vérifient que l'identifiant de requête est bien transmis. Ceux de `proxy.ts` vérifient l'identifiant et les adresses concernées. Les tests de bout en bout, dans un vrai navigateur, sont dans [`apps/web-e2e`](../web-e2e/README.md).

## L'image Docker

`Dockerfile` construit l'application avec `pnpm nx run web:build`, puis ne garde que le serveur autonome de Next.js. L'image finale tourne avec un utilisateur sans privilège, sur le port 3000. Dans `docker-compose.yml`, elle fait partie du profil `fronts` et répond sur http://localhost:3010.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas les commentaires, alors les explications sont ici. Les cibles `build`, `dev` et `start` sont créées par le greffon `@nx/next`. On ne change que quelques réglages.

| Clé                 | À quoi elle sert                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`              | Nom du projet dans Nx : `web`.                                                                                                                                   |
| `sourceRoot`        | Dossier des sources.                                                                                                                                             |
| `tags`              | `scope:web` : le site n'importe que son propre code et le code partagé. `type:app` : il n'importe aucune autre application.                                      |
| `targets.typecheck` | Vérifie les types du code (`tsconfig.app.json`) puis des tests (`tsconfig.spec.json`). Nx ne crée pas cette cible tout seul pour une application Next.js.        |
| `targets.build`     | Attend la compilation et la vérification des types des bibliothèques, et force `NODE_ENV=production` (le `.env` de la racine contient `development` pour l'API). |
| `targets.dev`       | `next dev` sur le port 3000, après la compilation du client typé.                                                                                                |
| `targets.start`     | `next start` sur le port 3000, en production.                                                                                                                    |

Les `dependencies` sont Next.js, React et les deux bibliothèques du dépôt (`@ortm/ui` et `@ortm/api-client`). Next.js, React et React DOM sont aussi déclarés dans les `devDependencies` de la racine (voir le README de la racine). Les outils (Nx, Vitest, Testing Library) ont besoin de les trouver depuis la racine, et pnpm installe la même version aux deux endroits.

## Configuration TypeScript

`tsconfig.json` ne vérifie rien lui-même. Il pointe seulement vers `tsconfig.app.json` et `tsconfig.spec.json`, comme dans les autres projets du dépôt. C'est le fichier que l'éditeur cherche : grâce à ces références, il trouve pour chaque fichier le bon projet. Avant, les tests étaient exclus de `tsconfig.json` et l'éditeur ne connaissait pas `tsconfig.spec.json` : il vérifiait les tests sans les types de Vitest et signalait `Cannot find name 'describe'`.

`tsconfig.app.json` sert au code de l'application et à `next build`. `next.config.ts` le désigne avec `typescript.tsconfigPath`, sinon Next.js lirait `tsconfig.json`. Next.js impose certaines valeurs : `jsx: react-jsx`, `module: esnext`, `moduleResolution: bundler`, `esModuleInterop`, `resolveJsonModule` et `isolatedModules`. On ajoute les types du navigateur (`lib`), `noEmit` (Next.js compile lui-même, TypeScript ne fait que vérifier), le greffon `next` pour l'éditeur, et les références vers le `tsconfig.lib.json` de `packages/ui` et de `packages/api-client` (Nx les tient à jour avec `nx sync`). Les fichiers inclus sont `src`, `next.config.ts` et les types que Next.js génère dans `.next/types` et `next-env.d.ts`. Ces deux derniers n'existent qu'après un `next build` ou un `next dev`, et la vérification des types marche sans eux. Un seul fichier généré est exclu : `.next/dev/types/validator.ts`, écrit par `next dev`. Next.js 16.5 y importe des types pour les route handlers dès que l'application a un fichier comme `icon.svg`, sans jamais s'en servir, et notre règle `noUnusedLocals` refusait alors toute vérification après un `next dev`. `next build` vérifie quand même les routes avec son propre fichier, `.next/types/validator.ts`. Next.js rajoute à chaque lancement les dossiers qu'il veut dans `include`, mais il ne touche pas à `exclude`.

`tsconfig.spec.json` sert aux tests. Il ajoute les types globaux de Vitest et couvre tous les fichiers de `src`, `next.config.ts`, `vitest.config.mts` et `vitest.setup.ts`.
