# Back-office (`apps/admin`)

L'espace de travail de la rédaction et de la régie, en Next.js 16 avec l'App Router. C'est une application séparée du site public (voir l'[ADR 0010](../../docs/adr/0010-trois-applications.md)) : son code n'est jamais envoyé aux visiteurs du site. Depuis l'étape 3 de la [feuille de route](../../docs/FEUILLE-DE-ROUTE.md), on peut s'y connecter et suivre tout le circuit d'un article : la journaliste l'écrit, l'éditeur le relit, l'administrateur le publie. Depuis l'étape 5, la régie des directs permet de planifier un direct, d'obtenir sa clé de diffusion, de le tester, de le démarrer, de le terminer ou de l'annuler. Depuis l'étape 6, on y gère aussi les communiqués du Conseil des ministres, les documents de la Direction, les réglages du site, les comptes et leurs permissions, les redirections des anciennes adresses, et on y lit le journal d'audit et la liste des abonnés. Depuis l'étape 7, on y envoie la lettre d'information et on suit la file de tâches qui fait le travail long (analyse antivirus, envoi des courriels).

```bash
pnpm dev:api      # l'API sur http://localhost:3333
pnpm dev:admin    # le back-office sur http://localhost:3001
pnpm db:seed:demo # comptes demo.journaliste, demo.editeur et demo.admin (mot de passe : DEMO_PASSWORD)
```

## Les pages

| Adresse                                     | Ce qu'on y fait                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| `/connexion`                                | identifiant et mot de passe, puis le code de vérification si l'API le demande     |
| `/`                                         | tableau de bord : raccourcis selon le rôle, derniers articles, état de l'API      |
| `/articles`                                 | liste filtrable (recherche, statut, « mes articles », tri, pagination)            |
| `/articles/nouveau`                         | rédaction d'un nouvel article                                                     |
| `/articles/[id]`                            | actions éditoriales, formulaire ou aperçu, historique des relectures              |
| `/directs`                                  | régie : liste des directs, relue toutes les 15 secondes                           |
| `/directs/nouveau`                          | planification d'un direct (titre, description, chaîne, début prévu)               |
| `/directs/[id]`                             | régie d'un direct : état, clé de diffusion, commandes, alerte des 12 heures       |
| `/communiques`                              | communiqués du Conseil, brouillons compris, filtrés par jour, mois, année, statut |
| `/communiques/nouveau`, `/communiques/[id]` | titre, date de la séance, texte, pièce jointe PDF, statut                         |
| `/direction`                                | appels d'offres, tarifs et biographies des anciens DG, filtrés par type et statut |
| `/direction/nouveau`, `/direction/[id]`     | type, présentation, année, région, date limite (appel d'offres), fichier          |
| `/reglages`                                 | nom du site, logo, photo du Conseil, coordonnées, réseaux, quatre yeux            |
| `/comptes`                                  | comptes, recherche par nom ou adresse, filtres par rôle et statut                 |
| `/comptes/nouveau`                          | invitation d'un compte, avec un rôle de rang inférieur au sien                    |
| `/comptes/[id]`                             | identité, rôle, statut, permissions individuelles datées, renvoi, suppression     |
| `/comptes/roles`                            | tableau des rôles ; modification et transfert du Super-Admin pour son titulaire   |
| `/redirections`                             | anciennes adresses du site et leur destination, ajout et suppression              |
| `/abonnes`                                  | abonnés à la lettre d'information, en lecture seule                               |
| `/lettre`                                   | nouveau numéro de la lettre, nombre d'abonnés confirmés, suivi des envois         |
| `/taches`                                   | état des trois files de tâches, tâches abandonnées avec leur erreur, relance      |
| `/journal`                                  | journal d'audit, filtré par famille d'actions, type d'élément, personne           |
| `/compte`                                   | identité, rôle, état de la sécurité                                               |
| `/compte/mot-de-passe`                      | changement du mot de passe, obligatoire tant qu'il est provisoire                 |
| `/compte/double-authentification`           | QR code, premier code, codes de secours ; obligatoire pour un administrateur      |

Les pages de l'espace de travail sont dans le groupe `src/app/(espace)`. Les parenthèses ne changent pas l'adresse : le groupe sert seulement à partager la barre de navigation (`(espace)/layout.tsx`) et la page d'erreur (`(espace)/error.tsx`). La page de connexion est en dehors, sans barre.

## Le BFF : le navigateur ne voit jamais de jeton

Le navigateur ne parle jamais à l'API. Il parle au serveur Next.js, qui joue le rôle de BFF (Backend For Frontend) et appelle l'API à sa place. Les jetons de l'API restent sur ce serveur, dans trois cookies :

| Cookie                | Contenu                                 | Durée                 |
| --------------------- | --------------------------------------- | --------------------- |
| `__Host-ortm-acces`   | jeton d'accès (JWT de 15 minutes)       | celle du jeton        |
| `__Host-ortm-session` | jeton de renouvellement, à usage unique | 14 jours, comme l'API |
| `__Host-ortm-csrf`    | jeton anti-CSRF                         | 14 jours              |

Les trois sont `HttpOnly` (JavaScript ne peut pas les lire), `Secure` (seulement en HTTPS, ou sur `localhost`) et `SameSite=Lax` (un formulaire posté depuis un autre site ne les emporte pas). Le préfixe `__Host-` oblige en plus le navigateur à refuser un cookie qui viserait un sous-domaine ou un autre chemin que `/`.

Le BFF a deux entrées. Les pages serveur lisent leurs données elles-mêmes, avec le jeton du cookie (`src/lib/server/api.ts`). Les composants client, eux, envoient leurs modifications aux route handlers de `src/app/bff` :

- `bff/auth/login` et `bff/auth/logout` ouvrent et ferment la session ;
- `bff/api/[...path]` est une passerelle vers l'API. Elle ne laisse passer qu'une liste courte de routes (profil, mot de passe, double authentification, articles, médias, catégories, régions, chaînes, directs et leurs quatre commandes), chacune avec ses méthodes. Le reste répond 404, même si l'API le connaît.

### Le renouvellement automatique

Le jeton d'accès ne vit que 15 minutes. Quand il arrive à 30 secondes de la fin, le serveur en demande un nouveau à l'API, sans que la personne s'en aperçoive. Pour une page, c'est `src/proxy.ts` qui le fait, parce qu'une page serveur n'a pas le droit d'écrire un cookie. Pour un appel au BFF, c'est `callWithSession` (`src/lib/server/bff.ts`), qui réessaie aussi une fois si l'API refuse le jeton.

Il y a un piège. Le jeton de renouvellement ne sert qu'une fois, et l'API ferme toute la session si un ancien jeton revient plus de 10 secondes après (c'est le signe d'un vol). Or un navigateur envoie souvent plusieurs requêtes en même temps. `src/lib/session/refresh.ts` ne lance donc qu'un seul renouvellement par jeton : les requêtes simultanées attendent le même résultat, et celles qui arrivent juste après le reçoivent pendant 10 secondes.

### La protection CSRF

Toute requête qui modifie quelque chose passe deux contrôles. D'abord l'origine : l'en-tête `Origin` doit être celui du back-office (`ADMIN_ORIGIN` en ligne, l'en-tête `Host` en local), et `Sec-Fetch-Site` doit valoir `same-origin` quand le navigateur l'envoie. Ensuite le jeton : l'en-tête `x-csrf-token` doit être égal au cookie `__Host-ortm-csrf`. Le layout lit ce cookie sur le serveur et donne sa valeur aux composants client (`src/lib/client/csrf.tsx`). Un autre site ne peut ni lire le cookie, ni lire nos pages, ni ajouter cet en-tête. La connexion elle-même est protégée, sinon un autre site pourrait connecter le navigateur au compte de l'attaquant. Le jeton change à chaque connexion et déconnexion.

### L'adresse du visiteur

L'API limite le nombre de tentatives de connexion par adresse IP. Vue de l'API, toutes les requêtes viennent du serveur Next.js. Le BFF lui transmet donc l'adresse du visiteur dans `x-client-ip`, avec le secret `BFF_SHARED_SECRET` dans `x-bff-key`. L'API ne croit l'adresse qu'avec ce secret. Il faut la même valeur des deux côtés.

## Les articles

Le formulaire (`src/components/article-form.tsx`) utilise React Hook Form avec le schéma Zod `createArticleSchema` de `@ortm/domain`, le même que celui de l'API. Les messages de Zod sont traduits en français (`src/lib/client/zod-fr.ts`). Quelques détails :

- la création envoie une clé d'idempotence. Si la connexion coupe pendant l'envoi, le nouvel essai garde la même clé, et l'API renvoie l'article déjà créé au lieu d'en faire un second ;
- la modification envoie la version lue. Si quelqu'un a enregistré entre-temps, l'API répond 409, et une fenêtre propose de recharger l'article ;
- tant qu'il reste des modifications non enregistrées, on prévient avant de quitter la page : fermeture de l'onglet (`beforeunload`) ou clic sur un lien interne (une question `confirm`) ;
- l'illustration est téléversée à part (`hero-upload.tsx`), avec un contrôle du format, de la taille (8 Mo) et du texte alternatif avant l'envoi ;
- chaque bouton d'envoi est désactivé pendant la requête, et aussi tant que React n'a pas pris la main sur la page (`src/lib/client/use-hydrated.ts`). Sans ça, un clic trop rapide laisserait le navigateur envoyer le formulaire tout seul, sans validation.

Les boutons d'action (`article-actions.tsx`) sont calculés sur le serveur avec `allowedArticleActions` de `@ortm/domain` : les actions possibles depuis le statut (`availableActions`), gardées seulement si les permissions de `/auth/me` les autorisent. Un éditeur voit « Approuver » mais pas « Publier ». Les actions destructives (dépublier, archiver, supprimer) ouvrent une fenêtre de confirmation en rouge, avec un motif obligatoire quand l'API en demande un. L'API revérifie tout de toute façon : ces règles servent seulement à ne pas montrer un bouton qui serait refusé.

## La régie des directs

La régie est visible pour qui a le droit `live:create` : le lien « Directs » de la barre et le raccourci du tableau de bord n'apparaissent qu'à ce moment-là. Sans `live:manage`, on ne voit que ses propres directs, et c'est l'API qui applique cette règle. Les commandes et la clé demandent en plus `live:operate`. Un éditeur peut donc planifier un direct, mais seul un technicien de la régie ou un administrateur peut le lancer. Pour un « Autre personnel », ces droits s'accordent un par un.

Le formulaire de planification (`live-plan-form.tsx`) reprend le schéma `createLiveSchema` du domaine. La date est saisie à l'heure de l'ordinateur puis envoyée en UTC, avec une clé d'idempotence comme pour les articles. L'API refuse une date passée, et son message s'affiche sous le champ.

La fiche d'un direct (`live-control-room.tsx`) relit l'état toutes les 10 secondes par `GET /admin/lives/:id`, seulement quand l'onglet est visible, et tout de suite quand on y revient. Le relevé s'arrête quand le direct est annulé ou que son replay est établi. Les commandes affichées suivent la machine à états du domaine (`canLiveTransition`) : test privé et démarrage depuis « Planifié », démarrage depuis « En test privé », fin depuis « En direct », annulation avant le début. Démarrer demande une confirmation, terminer et annuler une confirmation d'alerte. Si l'API refuse (encodeur éteint, statut changé entre-temps), son message s'affiche et l'état est relu.

La clé de diffusion n'est demandée qu'au clic sur « Afficher la clé de diffusion ». L'API la lit chez YouTube à ce moment-là et note la consultation dans le journal d'audit. Le back-office ne la garde que dans la mémoire de la page, avec un bouton pour copier l'adresse du serveur, un autre pour copier la clé, et un bouton pour la masquer. Elle disparaît d'elle-même quand le direct est terminé.

YouTube ne garde l'archive d'un direct que s'il dure moins de 12 heures. Dès 11 h 30 de direct (`isNearArchiveLimit` du domaine, la même règle que l'API), la fiche affiche une alerte qui demande de terminer le direct et d'en ouvrir un autre. Le problème signalé par la vérification automatique de l'API (`lastError`, par exemple un replay devenu illisible) s'affiche aussi en haut de la fiche et dans la liste.

## L'institution et les réglages

Les communiqués et les documents de la Direction ont chacun une liste, une page de création et une fiche. Les listes montrent aussi les brouillons, grâce à deux routes de lecture ajoutées à l'API pour l'étape 6 (`GET /admin/communiques` et `GET /admin/documents`, avec leur version par identifiant). Leurs filtres vivent dans l'adresse, comme ceux des articles : `src/lib/list-params.ts` les vérifie avec le schéma de l'API et ignore une valeur fausse au lieu de faire planter la page.

La pièce jointe d'un communiqué et le fichier d'un document partent vers l'API en `PRIVE`. Personne ne peut donc les lire par l'adresse des médias. Le site ne les sert qu'une fois le contenu publié, par sa propre adresse de téléchargement : un appel d'offres en brouillon ne fuit pas avant l'heure. La date limite d'un appel d'offres est saisie à l'heure de l'ordinateur, puis envoyée en UTC.

Les réglages utilisent les clés de l'API (`contact.email`, `social.x`...). Comme React Hook Form lit les points comme des objets imbriqués, le formulaire a ses propres noms et les traduit à l'envoi. Un réseau laissé vide est envoyé comme `null` : le site ne l'affiche plus. Le logo et la photo du Conseil réutilisent le composant de l'illustration des articles, avec leurs propres textes.

## Les comptes et les permissions

Le back-office suit les limites de l'API, et les explique au lieu de laisser échouer un envoi. Un compte de rang égal ou supérieur au sien (un autre administrateur, le Super-Admin, ou soi-même) reste en lecture seule, avec une phrase qui dit pourquoi. Le formulaire ne propose que les rôles de rang inférieur dont on a toutes les permissions. Une permission qu'on n'a pas soi-même ne peut être ni donnée ni retirée, donc sa case est désactivée, et `role:manage` n'est jamais proposé pour un autre rôle. Enfin, le rôle d'un compte n'est envoyé que s'il change, parce que l'API revérifie tout rôle reçu, même identique.

L'API reste la seule à décider : une requête forgée avec un vrai jeton anti-CSRF est refusée (`ELEVATION_INTERDITE`, `RANG_INSUFFISANT`), ce que vérifie le parcours Playwright. Le transfert du rôle de Super-Admin redemande le mot de passe et un code. Un mauvais code renvoie une erreur 401 `REAUTHENTIFICATION` : le BFF ne la prend pas pour une session expirée, donc il ne renouvelle rien et ne déconnecte personne.

Chaque page vérifie la permission dont elle a besoin. Sans elle, la page « Accès refusé » nomme la permission manquante en clair et propose de revenir au tableau de bord. Les liens de la barre suivent les mêmes règles (`src/lib/navigation.ts`), permissions individuelles comprises.

## Les écrans obligatoires du compte

Un compte créé par un administrateur reçoit un mot de passe provisoire. Tant qu'il n'est pas changé, toute page renvoie vers `/compte/mot-de-passe`, puis revient à la page demandée. De même, quand l'API exige la double authentification (`MFA_REQUIRED=true`, obligatoire en ligne), elle refuse les demandes d'un administrateur qui ne l'a pas activée, avec le code `MFA_A_ACTIVER`. Le back-office l'envoie alors vers `/compte/double-authentification`. Le QR code est produit dans le navigateur avec la bibliothèque `qrcode` : le secret ne part vers aucun service extérieur. Les dix codes de secours ne sont montrés qu'une fois, et le bouton « Continuer » attend qu'on coche « J'ai rangé ces codes en lieu sûr ».

## Jamais indexé

Le back-office ne doit jamais apparaître dans un moteur de recherche. On a mis trois protections, parce qu'aucune ne suffit seule.

`src/app/robots.ts` produit un `/robots.txt` qui interdit tout le site à tous les robots. Mais un moteur peut garder une adresse qu'il a trouvée ailleurs, sans jamais lire la page. Alors `src/app/layout.tsx` ajoute à chaque page la balise `<meta name="robots" content="noindex, nofollow, nocache">`. Enfin, `next.config.ts` envoie l'en-tête `X-Robots-Tag: noindex, nofollow, noarchive` avec toutes les réponses, y compris celles qui ne sont pas des pages HTML.

## Comment le code est rangé

```text
src/app              les pages, le layout et les route handlers du BFF (src/app/bff)
src/components       les composants : formulaires, fenêtres, boutons d'action, régie des directs
src/lib/session      cookies, jeton anti-CSRF, renouvellement, appel brut à l'API
src/lib/server       lecture des données par les pages serveur, outils du BFF
src/lib/client       ce qui tourne dans le navigateur : appel du BFF, alerte de sortie
src/proxy.ts         identifiant de requête, cookie anti-CSRF, renouvellement, redirection
test                 outils des tests : serveur MSW, données, requêtes Next.js
```

Les fichiers de `src/lib/server` commencent par `import 'server-only'` : si un composant client les importait par erreur, la compilation échouerait.

## Les variables d'environnement

| Variable                 | Rôle                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `API_URL`                | adresse de l'API vue par le serveur Next.js (`http://localhost:3333` par défaut)                                    |
| `BFF_SHARED_SECRET`      | secret partagé avec l'API, pour lui transmettre l'adresse du visiteur ; obligatoire en ligne, même valeur que l'API |
| `ADMIN_ORIGIN`           | adresse publique du back-office en ligne ; vide en local                                                            |
| `REFRESH_TOKEN_TTL_DAYS` | durée de vie des cookies de session, la même que dans l'API (14 jours par défaut)                                   |
| `SENTRY_DSN`             | adresse d'envoi des erreurs (GlitchTip ou Sentry) ; vide, rien n'est envoyé                                         |

Nx charge le fichier `.env` de la racine pour `pnpm dev:admin`.

## Le suivi des erreurs

Il marche comme sur le site public (voir [son README](../web/README.md)). La route qui reçoit les erreurs du navigateur est `/bff/erreurs`. Elle est ouverte sans session, parce que la page de connexion peut aussi avoir une erreur : elle contrôle l'origine et n'accepte que 30 envois par minute.

## Les tests

`pnpm nx test admin` lance les tests Vitest avec React Testing Library et MSW (Mock Service Worker). MSW intercepte les appels réseau et répond à la place du BFF ou de l'API, et toute requête sans réponse prévue fait échouer le test. Les tests couvrent :

- le rendu, la validation et les interactions des formulaires (connexion avec code, mot de passe, double authentification, article, illustration, boutons d'action, planification d'un direct) ;
- la régie d'un direct : relecture régulière de l'état, clé demandée au clic puis copiée et masquée, commandes avec confirmation, refus de l'API, alerte des 12 heures et règles de `src/lib/live-control.ts` ;
- les formulaires de l'étape 6 : communiqué, document de la Direction (date limite, année, région), fichier joint, réglages, invitation et modification d'un compte, permissions individuelles et d'un rôle, transfert du Super-Admin, actions sur un compte, redirections ;
- l'étape 7 : formulaire d'un numéro de la lettre (confirmation avant l'envoi), bouton de relance d'une tâche, état de l'analyse antivirus d'un fichier joint et ouverture par lien signé ;
- les refus : page « Accès refusé », liens cachés selon les droits, messages `ELEVATION_INTERDITE`, `RANG_INSUFFISANT` et permission manquante ;
- les cas d'erreur : identifiants refusés, trop d'essais, réseau coupé, conflit 409, erreurs par champ, article incomplet ;
- les boutons désactivés pendant l'envoi et l'alerte avant de quitter ;
- les route handlers du BFF (liste blanche, `PUT`, origine, jeton anti-CSRF, renouvellement puis nouvel essai, session gardée après une réauthentification ratée, cookies `HttpOnly`, aucun jeton dans les réponses) et `proxy.ts` (redirection, renouvellement unique pour des requêtes simultanées).

Les tests serveur commencent par `// @vitest-environment node` : ils tournent dans Node.js, sans faux navigateur. L'envoi réussi d'une image n'est pas testé ici, parce que le `fetch` de Node.js et MSW ne s'entendent pas sur les corps multipart dans jsdom. Le parcours Playwright le fait avec une vraie image. Les tests de bout en bout sont dans [`apps/admin-e2e`](../admin-e2e/README.md).

## L'image Docker

`Dockerfile` suit le même principe que celui du site : compilation avec Nx, puis seulement le serveur autonome de Next.js, avec un utilisateur sans privilège. Il copie aussi les `package.json` de `packages/domain` et de `packages/observability`, pour que leurs dépendances soient installées. L'image écoute sur le port 3001. Dans `docker-compose.yml`, elle fait partie du profil `fronts` et répond sur http://localhost:3011. Le navigateur accepte les cookies `Secure` sur `localhost` même sans HTTPS.

## Le bloc `nx` de `package.json` et la configuration TypeScript

Ils sont identiques à ceux du site public, expliqués dans [son README](../web/README.md). Seuls changent le nom (`admin`), le tag de portée (`scope:admin`, qui interdit d'importer le code du site) et le port (3001). `tsconfig.app.json` et `tsconfig.spec.json` font aussi référence à `packages/domain`, dont le back-office utilise les schémas et les règles. `tsconfig.spec.json` couvre en plus le dossier `test`.

Les dépendances propres au back-office sont `@ortm/domain` (schémas Zod et règles), `zod` (le même exemplaire que celui du domaine), `react-hook-form` et `@hookform/resolvers` (formulaires), `qrcode` (QR code de la double authentification) et `server-only` (interdit d'importer le code serveur dans le navigateur).
