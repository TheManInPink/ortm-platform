# Back-office (`apps/admin`)

L'espace de travail de la rédaction et de la régie, en Next.js 16 avec l'App Router. C'est une application séparée du site public (voir l'[ADR 0010](../../docs/adr/0010-trois-applications.md)) : son code n'est jamais envoyé aux visiteurs du site. Pour l'instant, il n'a qu'une page d'accueil minimale qui appelle l'API (`/api/v1/health/ready`). La connexion et le parcours de rédaction arrivent à l'étape 3 de la [feuille de route](../../docs/FEUILLE-DE-ROUTE.md).

```bash
pnpm dev:api      # l'API sur http://localhost:3333
pnpm dev:admin    # le back-office sur http://localhost:3001
```

Comme pour le site, le serveur Next.js appelle l'API à l'adresse `API_URL` (par défaut `http://localhost:3333`), une variable qui reste côté serveur. Le navigateur ne parle jamais directement à l'API. À l'étape 3, c'est ce serveur qui gardera les jetons de session dans des cookies `HttpOnly`.

## Jamais indexé

Le back-office ne doit jamais apparaître dans un moteur de recherche. On a mis trois protections, parce qu'aucune ne suffit seule.

`src/app/robots.ts` produit un `/robots.txt` qui interdit tout le site à tous les robots. Mais un moteur peut garder une adresse qu'il a trouvée ailleurs, sans jamais lire la page. Alors `src/app/layout.tsx` ajoute à chaque page la balise `<meta name="robots" content="noindex, nofollow, nocache">`. Enfin, `next.config.ts` envoie l'en-tête `X-Robots-Tag: noindex, nofollow, noarchive` avec toutes les réponses, y compris celles qui ne sont pas des pages HTML (images, fichiers, futures exportations).

Les trois sont vérifiées deux fois : par les tests Vitest (`src/app/robots.spec.ts`) et par les tests Playwright, qui lisent les vraies réponses du serveur.

## Comment c'est organisé

Le reste suit la même organisation que le site public (voir [son README](../web/README.md)) : `src/app/page.tsx` appelle l'API, `src/lib/api.ts` crée le client typé, `src/proxy.ts` crée l'identifiant de requête transmis à l'API, et Tailwind CSS 4 utilise le thème de `@ortm/ui`. L'en-tête est sombre, pour qu'on voie tout de suite qu'on n'est pas sur le site public. À l'étape 3, `proxy.ts` renverra aussi vers la page de connexion quand la session manque.

## Les tests

`pnpm nx test admin` lance les tests Vitest avec React Testing Library : page d'accueil avec une API qui répond puis en panne, `proxy.ts`, et les trois protections contre l'indexation. Les tests de bout en bout sont dans [`apps/admin-e2e`](../admin-e2e/README.md).

## L'image Docker

`Dockerfile` suit le même principe que celui du site : compilation avec Nx, puis seulement le serveur autonome de Next.js, avec un utilisateur sans privilège. L'image écoute sur le port 3001. Dans `docker-compose.yml`, elle fait partie du profil `fronts` et répond sur http://localhost:3011.

## Le bloc `nx` de `package.json` et la configuration TypeScript

Ils sont identiques à ceux du site public, expliqués dans [son README](../web/README.md). Seuls changent le nom (`admin`), le tag de portée (`scope:admin`, qui interdit d'importer le code du site) et le port (3001).
