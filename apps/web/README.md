# Site public (`apps/web`)

Le portail public de l'ORTM, en Next.js 16 avec l'App Router. Il est en lecture seule : on n'y crée pas de compte. Il montre l'accueil (directs, journaux du jour, articles à la une), la liste des articles avec ses filtres, la page de chaque article, les rubriques, les régions et les communiqués du Conseil des ministres. Depuis l'étape 5, il a aussi l'audiovisuel : les journaux télévisés, les émissions de chaque chaîne, les radios en direct, la rubrique Sport, et les directs, dont la page devient celle du replay à la même adresse. Depuis l'étape 6, chaque communiqué a sa propre page, et la Direction générale publie ses appels d'offres, ses tarifs et les biographies des anciens directeurs généraux.

```bash
pnpm dev:api    # l'API sur http://localhost:3333
pnpm dev:web    # le site sur http://localhost:3000
```

## Les variables d'environnement

Nx lit le fichier `.env` de la racine pour chaque tâche, alors c'est là qu'on les change. Aucune n'a le préfixe `NEXT_PUBLIC_` : elles restent sur le serveur Next.js et ne partent jamais au navigateur.

| Variable            | À quoi elle sert                                                                                                                                                                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL`           | Adresse de l'API vue par le serveur Next.js (`http://localhost:3333` par défaut).                                                                                                                                                                                                                                |
| `PUBLIC_API_URL`    | Adresse de l'API vue par le navigateur, pour télécharger les pièces jointes des communiqués. Par défaut, la même que `API_URL`.                                                                                                                                                                                  |
| `PUBLIC_WEB_URL`    | Adresse publique du site, pour les adresses canoniques, Open Graph, le JSON-LD et le plan du site.                                                                                                                                                                                                               |
| `REVALIDATE_SECRET` | Secret de la route `/api/revalidate`, le même que celui de l'API. Sans lui, la route répond 503 et le cache se renouvelle seulement avec le temps.                                                                                                                                                               |
| `BFF_SHARED_SECRET` | Secret partagé avec l'API. Il lui fait croire l'adresse IP du visiteur (recherche, lettre d'information, redirections) et reconnaître le serveur du site quand il remplit son cache (voir « Les données et le cache »). Obligatoire en ligne : l'API refuse de démarrer sans lui, et il faut la même valeur ici. |
| `APP_ENV`           | Seule la valeur `production` ouvre le site aux moteurs de recherche. Ailleurs, `robots.txt` ferme tout et les pages portent `noindex`.                                                                                                                                                                           |
| `SENTRY_DSN`        | Adresse d'envoi des erreurs (GlitchTip ou Sentry). Vide : rien n'est envoyé.                                                                                                                                                                                                                                     |

## Comment c'est organisé

`src/app/layout.tsx` est la mise en page commune. On y trouve l'en-tête avec le logo réglé dans le back-office, l'horloge, le bandeau « À LA UNE », la zone principale, le bloc « Communiqué du Conseil des ministres » et le pied de page. Les morceaux sont dans `src/components`. Les pages sont rangées comme leurs adresses : `src/app/articles/page.tsx` pour `/articles`, `src/app/articles/[slug]/page.tsx` pour un article, et ainsi de suite pour `/categories`, `/regions`, `/communiques`, `/newsletter`, `/journaux`, `/emissions`, `/radios`, `/sport`, `/directs` et `/direction`.

L'horloge (`live-clock.tsx`) n'est calculée que dans le navigateur, avec `Intl.DateTimeFormat` et le fuseau de l'appareil. Le serveur ne connaît pas l'heure du visiteur, et une page en cache afficherait sinon l'heure de sa construction. Pendant l'hydratation, une ligne vide de même hauteur évite que la page bouge.

Le bandeau (`ticker.tsx`) fait défiler deux copies de la liste des titres. La seconde sert seulement à boucler sans trou : elle est cachée aux lecteurs d'écran et ses liens sont hors de la tabulation. Un bouton placé avant les titres met le défilement en pause, et le survol ou le focus clavier l'arrêtent aussi. Quand le système demande moins d'animations (`prefers-reduced-motion`), rien ne bouge et le bouton disparaît.

Les filtres des listes vivent dans l'adresse de la page (`src/lib/filters.ts`). Les formulaires sont de simples formulaires GET, qui marchent sans JavaScript. Les valeurs sont nettoyées avant d'aller à l'API : une faute de frappe dans l'adresse ne doit pas donner une page d'erreur. Si l'adresse contient des champs vides ou des valeurs refusées, la page redirige vers sa forme propre. Une même recherche a donc toujours une seule adresse. Le bouton « Réinitialiser les filtres » ramène à la liste sans filtre.

## L'audiovisuel

`/journaux` liste les journaux télévisés, avec un formulaire GET pour filtrer par chaîne, par créneau (13H, 20H, Kibaru...) et par date. `/emissions` a un onglet « Tout » puis un onglet par chaîne, dans l'ordre réglé dans le back-office : ORTM 1, ORTM 2, Radio Mali, Chaîne 2 et Radio Rurale. La page d'une émission montre ses épisodes, avec leur transcription repliée quand elle existe. `/radios` mène à la page de chaque radio, qui a son direct, ses émissions et ses derniers replays. `/sport` réunit les émissions sportives et les derniers articles de la rubrique Sport.

`/directs` montre les directs en cours, les directs annoncés et les replays. La page d'un direct (`/directs/[slug]`) garde la même adresse du début à la fin : d'abord l'annonce, puis le lecteur pendant le direct, puis « replay en préparation », et enfin le replay. Le composant `LiveRefresher` relit la page toutes les 30 secondes tant que le statut peut encore changer, et seulement si l'onglet est visible. Un direct annulé ou en test privé donne une page 404.

Les lecteurs sont dans `src/components/players`, et le choix du lecteur dans `src/lib/players.ts`. Il y en a trois. Une vidéo YouTube passe par `youtube-nocookie.com`, avec `autoplay=0`, sans la permission `autoplay` dans l'attribut `allow` de l'iframe. Un flux HLS (`.m3u8`) passe par hls.js, chargé avec un `import()` seulement quand le navigateur ne sait pas lire le HLS tout seul (Safari le sait) : les autres pages ne téléchargent jamais hls.js. Un son (radio en `AUDIO`, épisode en fichier) passe par la balise `<audio>` du navigateur.

Aucun lecteur ne démarre tout seul. Les balises `<audio>` et `<video>` ont leurs commandes, `preload="none"` et jamais `autoplay`. hls.js est créé avec `autoStartLoad: false` : il ne télécharge le flux qu'au premier appui sur lecture. Dans les listes (journaux, épisodes), un bouton affiche une image et ne met le lecteur dans la page qu'au clic, puis lui donne le focus. Une page de douze journaux ne charge donc pas douze lecteurs YouTube. Enfin, l'en-tête `Permissions-Policy` contient `autoplay=()` : même un lecteur intégré ne peut pas lancer une lecture sans un clic.

Quand le flux ne répond pas (erreur de la balise, erreur fatale de hls.js, direct sans lecteur), le lecteur affiche « Flux indisponible » avec un bouton « Réessayer » et un lien vers les replays ou les émissions. Réessayer détruit l'instance de hls.js et en crée une nouvelle. Quand on change de page, le lecteur est nettoyé : hls.js est détruit, la balise est mise en pause, sa source est retirée et `load()` ferme la connexion. Sans ça, une radio continuerait à télécharger son flux en arrière-plan.

## Les erreurs et la vitesse

`src/instrumentation.ts` signale les erreurs du serveur, et `src/instrumentation-client.ts` celles du navigateur. Le navigateur n'envoie rien à l'extérieur : il écrit à `/api/erreurs`, sur le site lui-même, qui contrôle l'origine et le débit puis transmet à GlitchTip. Chaque erreur porte l'identifiant de la requête, que `proxy.ts` donne à la page dans l'en-tête `Server-Timing`. Rien de personnel ne part, et la liste exacte est dans [`packages/observability`](../../packages/observability/README.md).

`src/components/web-vitals.tsx` mesure la vitesse réelle chez les visiteurs (LCP, INP, CLS, FCP, TTFB). Il envoie un seul lot quand la page est quittée, à `/api/web-vitals`, qui le transmet à l'API. Un lot contient le type de page (« article ») et des nombres : pas d'adresse, pas de cookie, pas d'identifiant.

## La Direction générale

`/direction` montre les trois derniers documents de chaque rubrique, avec un lien « Tout voir » et le nombre total. Chaque rubrique a sa page paginée : `/direction/appels-d-offres`, `/direction/tarifs` et `/direction/anciens-directeurs-generaux`. Une rubrique inconnue donne une page 404. Les rubriques sont décrites une seule fois, dans `src/lib/direction.ts`.

Chaque document est une carte (`document-card.tsx`) : son type, son titre, sa date de publication, son année et sa région quand il en a, puis sa présentation et le lien de téléchargement. Le lien annonce le type du fichier et son poids avant le clic, par exemple « (tableur, 1,5 Mo) ». Pour les lecteurs d'écran, il contient aussi le titre du document, sinon toutes les cartes auraient le même lien « Télécharger ». Un appel d'offres montre en plus sa date limite, à l'heure de Bamako, et le mot « Ouvert » ou « Clos » : la couleur n'est jamais seule à porter l'information. Une biographie rédigée sans fichier se lit directement dans sa carte, retours à la ligne compris.

La page d'un communiqué (`/communiques/[slug]`) montre son titre, la date de la séance, le lien vers sa pièce jointe et son texte. Le titre de chaque communiqué de la liste y mène. Ces pages et celles de la Direction sont dans le plan du site.

## Les données et le cache (ISR)

Toutes les lectures passent par `src/lib/data.ts`, en GraphQL, avec les requêtes typées de `@ortm/api-client`. Chaque appel porte des étiquettes de cache (`articles`, `accueil`, `communiques`, `reglages`, `referentiels`, `audiovisuel`, `directs`, `direction`) et une durée de vie : 30 secondes pour les directs, une minute pour l'accueil, cinq minutes pour le reste. Les pages sont donc construites une fois puis servies depuis le cache.

Quand la rédaction publie, dépublie ou archive un article, l'API appelle `POST /api/revalidate` avec le secret `REVALIDATE_SECRET` et la liste des contenus touchés. Elle le fait aussi après un communiqué, un changement de réglages, de rubrique ou de région, un journal, une émission, un épisode ou une chaîne enregistrés (`audiovisuel`), à chaque changement de statut d'un direct (`directs`, plus `accueil` quand il commence ou s'arrête), et après un document de la Direction enregistré (`direction`). La route vérifie le secret en temps constant, valide la liste avec le schéma partagé de `@ortm/domain`, puis invalide les étiquettes avec `revalidateTag(étiquette, { expire: 0 })`. La visite suivante reconstruit la page avec les nouvelles données. Si l'appel se perd, la durée de vie prend le relais.

Pendant `next build`, l'API n'est pas toujours joignable (CI, image Docker). Les pages de l'accueil, des rubriques, des régions, des radios et du sport se construisent alors avec un contenu vide, et le message « API injoignable pendant le build » apparaît dans le journal. Elles sont reconstruites dès le premier appel de l'API, ou à la fin de leur durée de vie. Les pages d'articles, de rubriques, de régions, de radios et de directs ne sont jamais construites d'avance (`generateStaticParams` renvoie une liste vide) : chacune l'est à sa première visite. Hors du build, une erreur de l'API remonte : Next.js garde la dernière bonne version de la page, ou affiche `error.tsx` avec un bouton « Réessayer ».

La mise en page ne fait jamais échouer une page. Sans API, elle prend des valeurs par défaut (sigle ORTM, année en cours).

Vue de l'API, toutes ces lectures viennent de la même adresse, celle du serveur Next.js. Si l'API les comptait comme celles d'un visiteur, tout le public se partagerait la limite d'une seule personne (240 requêtes par minute et par route). Les lectures du cache présentent donc `BFF_SHARED_SECRET` seul (`serverHeaders` dans `src/lib/visitor.ts`). L'API les reconnaît et leur applique un plafond à part, plus haut (`RATE_LIMIT_SERVER_PER_MINUTE`, 3000 par défaut). Cette valeur ne change jamais, et c'est important : Next.js met les en-têtes dans la clé de son cache, et l'adresse de chaque visiteur créerait une copie du cache par visiteur. Les recherches font exception. Elles ne se répètent presque jamais, donc le cache ne leur sert à rien : `getArticles` les envoie sans cache (`cache: 'no-store'`), avec l'adresse du visiteur. L'API compte alors chaque recherche pour la personne qui la fait. Quelqu'un qui enchaîne les recherches est freiné sans bloquer les autres.

## Le référencement

Chaque page donne son titre, sa description et son adresse canonique. Les articles ont aussi leur carte Open Graph et leurs données structurées `NewsArticle` (`src/lib/seo.ts`), placées dans une balise `script` où le caractère `<` est échappé. `src/app/sitemap.ts` liste les pages, les rubriques, les régions, tous les articles publiés, les émissions, les radios et les replays. `src/app/robots.ts` ouvre le site en production seulement.

`src/proxy.ts` remplace l'ancien `middleware.ts`. Il crée l'identifiant de requête `x-request-id`, et il redirige les adresses de l'ancien site. Pour une adresse qui n'appartient pas au nouveau site, il demande à l'API (`/api/v1/redirects/resolve`) si elle a une nouvelle destination, puis répond 301 ou 302. Les réponses sont gardées cinq minutes en mémoire, absences comprises, et l'API a 1,5 seconde pour répondre : une API lente ne bloque pas le site. Les adresses du nouveau site (`/articles`, `/categories`, `/direction`...) ne déclenchent aucun appel. Leur liste est dans `@ortm/domain` (`SITE_PATH_PREFIXES`), partagée avec l'API et le back-office : depuis l'étape 6, ils refusent d'enregistrer une redirection depuis une de ces adresses, puisqu'elle ne serait jamais suivie.

## La lettre d'information

Le formulaire du pied de page passe par une action serveur (`src/lib/newsletter.ts`). Le navigateur ne parle jamais à l'API : le serveur Next.js l'appelle avec l'adresse du visiteur et `BFF_SHARED_SECRET`, sinon la limite de l'API (cinq demandes par minute) compterait tous les visiteurs ensemble. La saisie est gardée après une erreur, parce que React vide le formulaire après chaque envoi. Les pages `/newsletter/confirmation` et `/newsletter/desinscription` lisent le jeton après le `#` de l'adresse, que le navigateur n'envoie jamais au serveur. Elles attendent un clic avant d'appeler l'API, car certains antivirus de messagerie ouvrent les liens tout seuls.

## L'accessibilité

Le site vise le niveau AA de WCAG 2.2. Les couleurs viennent du thème de `@ortm/ui`, dont les contrastes sont vérifiés par un test. Chaque page a un titre de niveau 1, des zones nommées, et un lien « Aller au contenu » qui donne le focus à la zone principale. Les messages des formulaires sont dans une zone `role="status"`, et les champs en erreur sont marqués `aria-invalid`. Les cases cliquables font au moins 44 pixels de haut. La mise en page tient sur un écran de 320 pixels sans défilement horizontal. Les tests de bout en bout le vérifient avec axe, sur ordinateur et à 320 pixels.

`next.config.ts` ajoute des en-têtes de sécurité à toutes les réponses (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, qui refuse la caméra, le micro, la localisation et la lecture automatique). La politique de sécurité du contenu (CSP) viendra à l'étape 9. Il demande aussi à Next.js de compiler `@ortm/ui`, livrée en TypeScript. La sortie `standalone` n'est activée que dans l'image Docker (`NEXT_OUTPUT=standalone`) : sous Windows, ses liens symboliques demandent des droits d'administrateur, et Nx n'arrive pas à les mettre en cache.

Les styles passent par Tailwind CSS 4. `postcss.config.mjs` branche Tailwind, et `src/app/global.css` importe Tailwind, le thème commun de `@ortm/ui`, l'animation du bandeau et la mise en forme du texte des articles (du HTML saisi dans le back-office, sur lequel on ne peut pas poser de classes).

## Les tests

`pnpm nx test web` lance les tests Vitest avec React Testing Library. Ils couvrent l'ordre du héros de l'accueil, la pause du bandeau au clavier, l'horloge (et l'absence d'heure côté serveur), la pagination, le pied de page, les filtres lus dans l'adresse, la route `/api/revalidate` (secret, contenus refusés), les redirections du proxy (mémoire, panne de l'API, destination hors du site refusée), les actions de la lettre d'information et le JSON-LD. Pour l'audiovisuel, ils vérifient le choix des lecteurs, l'adresse youtube-nocookie sans lecture automatique, le lecteur HLS avec un faux hls.js (chargement à la demande, téléchargement au premier appui sur lecture, « Flux indisponible », nouvel essai, nettoyage), le bouton qui charge le lecteur au clic, la relecture des directs, et la page d'un direct à chaque statut. Pour l'étape 6, ils vérifient les rubriques de la Direction, les dates limites à l'heure de Bamako, l'état « Ouvert » ou « Clos », les cartes (lien annoncé avec le type et le poids, biographie sans fichier), la page d'une rubrique (404, adresse corrigée) et celle d'un communiqué. Les tests de bout en bout, dans un vrai navigateur, sont dans [`apps/web-e2e`](../web-e2e/README.md).

## L'image Docker

`Dockerfile` construit l'application avec `pnpm nx run web:build`, puis ne garde que le serveur autonome de Next.js. Il copie d'abord les `package.json` des bibliothèques dont le site dépend (`ui`, `api-client`, `domain` et `observability`), pour profiter du cache de Docker. L'image finale tourne avec un utilisateur sans privilège, sur le port 3000. Dans `docker-compose.yml`, elle fait partie du profil `fronts` et répond sur http://localhost:3010. L'API du même fichier l'appelle par le réseau Docker (`http://web:3000/api/revalidate`).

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

Les `dependencies` sont Next.js, React, hls.js (lecteur HLS, chargé seulement quand il sert) et les trois bibliothèques du dépôt : `@ortm/ui`, `@ortm/api-client` et `@ortm/domain` (pour la liste des contenus que l'API peut rafraîchir et les règles de la lettre d'information). Next.js, React et React DOM sont aussi déclarés dans les `devDependencies` de la racine (voir le README de la racine). Les outils (Nx, Vitest, Testing Library) ont besoin de les trouver depuis la racine, et pnpm installe la même version aux deux endroits.

## Configuration TypeScript

`tsconfig.json` ne vérifie rien lui-même. Il pointe seulement vers `tsconfig.app.json` et `tsconfig.spec.json`, comme dans les autres projets du dépôt. C'est le fichier que l'éditeur cherche : grâce à ces références, il trouve pour chaque fichier le bon projet. Avant, les tests étaient exclus de `tsconfig.json` et l'éditeur ne connaissait pas `tsconfig.spec.json` : il vérifiait les tests sans les types de Vitest et signalait `Cannot find name 'describe'`.

`tsconfig.app.json` sert au code de l'application et à `next build`. `next.config.ts` le désigne avec `typescript.tsconfigPath`, sinon Next.js lirait `tsconfig.json`. Next.js impose certaines valeurs : `jsx: react-jsx`, `module: esnext`, `moduleResolution: bundler`, `esModuleInterop`, `resolveJsonModule` et `isolatedModules`. On ajoute les types du navigateur (`lib`), `noEmit` (Next.js compile lui-même, TypeScript ne fait que vérifier), le greffon `next` pour l'éditeur, et les références vers le `tsconfig.lib.json` de `packages/ui`, `packages/domain` et `packages/api-client` (Nx les tient à jour avec `nx sync`). Les fichiers inclus sont `src`, `next.config.ts` et les types que Next.js génère dans `.next/types` et `next-env.d.ts`. Ces deux derniers n'existent qu'après un `next build` ou un `next dev`, et la vérification des types marche sans eux. Un seul fichier généré est exclu : `.next/dev/types/validator.ts`, écrit par `next dev`. Next.js 16.5 y importe des types pour les route handlers dès que l'application a un fichier comme `icon.svg`, sans jamais s'en servir, et notre règle `noUnusedLocals` refusait alors toute vérification après un `next dev`. `next build` vérifie quand même les routes avec son propre fichier, `.next/types/validator.ts`. Next.js rajoute à chaque lancement les dossiers qu'il veut dans `include`, mais il ne touche pas à `exclude`.

`tsconfig.spec.json` sert aux tests. Il ajoute les types globaux de Vitest et couvre tous les fichiers de `src`, `next.config.ts`, `vitest.config.mts` et `vitest.setup.ts`.
