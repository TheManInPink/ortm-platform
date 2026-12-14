# Rapport technique

Ce rapport explique comment la plateforme est construite et pourquoi on a fait ces choix. Il a d'abord porté sur le back-end, puis sur les deux fronts à partir de l'étape 2. Les décisions importantes sont aussi détaillées une par une dans `docs/adr`.

## 1. Les versions

On voulait les dernières versions stables, mais sans conflit entre elles. On a relevé les versions dans le registre npm le 1er décembre 2026, et il a fallu faire quelques exceptions.

TypeScript 7 venait de sortir, mais Nx 24, les modules GraphQL et Swagger de NestJS et typescript-eslint n'acceptent pas encore plus que la 6.0. On est donc resté sur TypeScript 6.0.3.

Pour Prisma, l'étiquette « latest » de la ligne de commande pointait vers une version candidate de la 8, alors que le client était en 7.10.1. Comme les deux doivent avoir exactement la même version, on a figé les deux sur 7.10.1.

GraphQL 17 existe, mais beaucoup d'outils attendent encore la 16. On a pris la 16.15. Pour pnpm, on a gardé la version 10.33 installée sur le poste, qui est aussi celle du gabarit Nx 24.

Le reste est à jour : Node.js 26 LTS, Nx 24.1, NestJS 12.6, Zod 4, PostgreSQL 18, Vitest 5.

Pour les fronts (étape 2, relevé du 9 décembre 2026), on a pris Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.5, Playwright 1.65.2, React Testing Library 16.3 et jsdom 31. Le générateur de Nx installait Next.js 16.4 : on est passé à la 16.5.1, sortie deux jours plus tôt, qui respecte notre délai de 24 heures avant d'accepter une nouvelle version (`minimumReleaseAge`). Nx 24.1.1 venait aussi de sortir. On a gardé les greffons Nx en 24.1.0, parce qu'ils doivent tous avoir exactement la même version que `nx`, et qu'une montée de version de Nx mérite sa propre pull request.

Pour le site public (étape 4, relevé du 10 décembre 2026), on a ajouté `@axe-core/playwright` 4.14.1 pour les contrôles d'accessibilité, et deux greffons de GraphQL Code Generator pour typer les requêtes : `typescript-operations` 7.0.4 et `typed-document-node` 8.0.0. La fausse API des tests utilise la même bibliothèque `graphql` 16.15 que l'API.

Pour l'audiovisuel (étape 5, relevé du 13 décembre 2026), on a ajouté hls.js 1.7.5 au site public. C'est la dernière version stable, et elle ne dépend d'aucune autre bibliothèque.

ESLint 10 nous a obligés à choisir les greffons avec soin. Le générateur de Next.js ajoutait `eslint-config-next`, qui embarque `eslint-plugin-react`, `eslint-plugin-import` et `eslint-plugin-jsx-a11y`. Aucun des trois n'annonce la prise en charge d'ESLint 10. On l'a donc retiré. On utilise à la place `@next/eslint-plugin-next` (les règles de Next.js seules), le réglage React de Nx, qui sous ESLint 10 ne garde que `eslint-plugin-react-hooks` et `eslint-plugin-import-x`, et `eslint-plugin-jsx-a11y-x` pour l'accessibilité. Ce dernier est une reprise de `jsx-a11y` maintenue par la communauté ESLint, qui accepte ESLint 10.

## 2. L'architecture

L'API est une seule application NestJS, découpée en modules : articles, directs, comptes, médias, institution, site. On a écarté les microservices, qui auraient compliqué le travail d'une petite équipe sans rien apporter au départ. Un module pourra être extrait plus tard si besoin, parce qu'il ne parle aux autres qu'à travers leurs services.

Les règles métier pures (cycle éditorial, permissions, schémas de validation) sont dans `packages/domain`. Cette bibliothèque ne dépend ni de la base ni de NestJS, ce qui permet de la tester seule et de la réutiliser dans les fronts. L'accès à la base est dans `packages/database`.

Les deux fronts sont des applications séparées : `apps/web` pour le public et `apps/admin` pour le back-office. Des règles Nx, vérifiées par ESLint, empêchent un front d'importer la base, le code de l'API ou le code de l'autre front (section 6 ter).

On a retiré Webpack, que le générateur Nx proposait. Il n'apporte rien à un serveur Node.js en modules ES. On compile avec `tsc`, donc le code qui tourne correspond ligne à ligne à ce qu'on a écrit.

## 3. La base de données

Le schéma est dans `packages/database/prisma/schema.prisma`, avec un commentaire sur chaque champ. Les identifiants sont des UUID v7 : impossibles à deviner, mais triés par date, ce qui garde les index efficaces. Toutes les dates sont stockées en UTC, et c'est l'interface qui les affiche à l'heure locale.

Certaines règles sont écrites directement en SQL dans les migrations, en plus du code. Ainsi, la base refuse un état incohérent même si le programme a un bug. Par exemple, il ne peut y avoir qu'un seul Super-Admin : la colonne `super_admin_slot` vaut `TRUE` pour lui et `NULL` pour tous les autres, et elle est unique. Le journal d'audit est protégé par un déclencheur qui refuse toute modification et toute suppression. Un direct déjà diffusé ne peut pas être supprimé, ce qui garantit que son replay reste sur le site.

La recherche se fait avec la recherche plein texte de PostgreSQL, en français et sans tenir compte des accents. On évite ainsi un moteur de recherche séparé.

La CI compare les migrations au schéma à chaque pull request et échoue s'ils ne correspondent plus.

## 4. La sécurité

Toutes les routes sont fermées par défaut. Un garde global refuse une route qui ne dit pas explicitement qui peut l'utiliser. Un test parcourt toutes les routes de la documentation OpenAPI et échoue si l'une d'elles devient publique sans être dans une liste prévue.

Le contrôle se fait aussi au niveau de chaque ressource. Un journaliste qui demande l'article d'un autre reçoit une erreur 404, pour ne même pas savoir que l'article existe. Un opérateur ne gère que ses propres directs. Et si un client envoie des champs comme `authorId` ou `status`, ils sont simplement ignorés.

Personne ne peut se donner plus de droits qu'il n'en a. On ne gère que des comptes de rang inférieur, on n'accorde que des permissions qu'on possède, et le rôle Super-Admin ne s'obtient par aucun formulaire. Son transfert demande le mot de passe, un code de double authentification et un destinataire lui aussi protégé.

Pour les sessions, le jeton d'accès dure 15 minutes et ne contient aucun droit : les droits sont relus en base à chaque requête. Une suspension ou une déconnexion prend donc effet tout de suite. Le jeton de renouvellement ne sert qu'une fois. Si un ancien jeton revient, c'est probablement un vol, et la session est fermée. L'API n'utilise aucun cookie, ce qui la protège des attaques CSRF.

Le reste est plus classique : mots de passe hachés avec Argon2id, blocage de 15 minutes après 5 échecs, même message d'erreur pour un compte inconnu ou un mauvais mot de passe, double authentification TOTP avec un secret chiffré, limitation du nombre de requêtes, CORS limité aux adresses exactes du site, HTML nettoyé, type réel des fichiers vérifié, requêtes GraphQL limitées en taille et en profondeur, erreurs sans détails internes, journaux sans jeton ni données personnelles.

Enfin, l'API refuse de démarrer en production si un réglage est dangereux (double authentification désactivée, adresse en HTTP, secret partagé avec les serveurs Next.js absent ou trop court, disque local, directs simulés). Le mode `staging`, utilisé pour les démonstrations, garde la sécurité mais permet les services simulés.

## 5. La rédaction

Le cycle d'un article est une machine à états, dans `packages/domain/src/lib/editorial.ts`, testée sans base de données. On n'approuve pas son propre article (règle des quatre yeux, réglable). Si deux personnes modifient le même article en même temps, la seconde reçoit une erreur 409 au lieu d'écraser le travail de la première. Une même requête envoyée deux fois avec la même clé `Idempotency-Key` ne crée pas de doublon, ce qui compte sur un réseau lent.

La publication planifiée est une seule requête SQL qui ne touche que les articles arrivés à échéance. Même avec deux serveurs, un article n'est publié qu'une fois. L'auteur d'un article reste toujours le même, même quand un éditeur le corrige, et chaque version garde le nom de la personne qui l'a enregistrée.

## 6. Les directs et le replay

Un direct et son replay sont la même fiche, à la même adresse. Quand l'opérateur termine le direct, la vidéo apparaît tout de suite dans la liste des replays avec la mention « en cours de préparation ». Ensuite, une tâche vérifie chaque minute l'état de la vidéo chez YouTube et la passe en « replay disponible » dès qu'elle est prête. Cette tâche rattrape aussi un direct lancé ou arrêté directement dans YouTube Studio.

La clé de diffusion n'est jamais enregistrée chez nous. On la demande à YouTube au moment où l'opérateur en a besoin, et chaque consultation est notée dans le journal d'audit.

Il reste une limite : on ne peut pas empêcher quelqu'un de supprimer la vidéo dans YouTube Studio. Dans ce cas, la page reste en ligne avec un message, et une alerte apparaît en régie. Garder une copie des enregistrements ailleurs reste une bonne idée.

L'adaptateur YouTube est testé avec des réponses simulées. Un essai réel est possible avec un compte personnel, en suivant `docs/runbooks/essai-youtube.md`.

## 6 bis. Les contrats pour les fronts

Chaque liste accepte un paramètre `sort` qui prend une valeur dans une liste fermée (par exemple `recent`, `ancien` ou `titre`). Une autre valeur est refusée : le client ne peut donc jamais choisir lui-même une colonne de tri. Pour la recherche, le tri `pertinence` reprend le classement de PostgreSQL. Les valeurs permises sont écrites dans les deux contrats. Dans OpenAPI, c'est une énumération. Dans le schéma GraphQL, `sort` reste un texte, mais sa description donne la liste et la valeur par défaut. Cette description est lue dans le schéma Zod partagé avec REST, donc les deux documentations ne peuvent pas se contredire.

GraphQL couvre maintenant tout ce que le site public affichera : la page d'accueil en une seule requête, les réglages, les émissions avec leurs épisodes, les documents, les mois qui contiennent des communiqués, les créneaux des journaux et la page d'un direct. Les résolveurs appellent les mêmes services que REST, donc il n'y a toujours aucune règle en double.

La bibliothèque `@ortm/api-client` génère les types à partir des contrats à chaque build : `openapi-typescript` pour REST et GraphQL Code Generator pour GraphQL. Si l'API change sans que le front suive, c'est la compilation qui échoue. On l'a vérifié : un test contient un appel avec un tri qui n'existe pas, et TypeScript doit le refuser. Petite remarque : `openapi-typescript` déclare attendre TypeScript 5. On l'a essayé avec notre TypeScript 6 et le résultat est correct, mais il faudra surveiller ses prochaines versions. Pour l'instant, les réponses REST ne sont pas encore décrites dans OpenAPI : côté REST, seuls les paramètres et les corps envoyés sont typés, alors que GraphQL type aussi les réponses. Le site public passera donc surtout par GraphQL. Comme GraphQL Code Generator ne recopie pas les descriptions des arguments, le client exporte aussi un type `Sorts`, tiré d'OpenAPI, qui donne les tris permis pour chaque liste. Le front s'en sert pour typer la variable `sort` de ses requêtes GraphQL.

En ligne, Swagger et GraphiQL demandent un mot de passe (HTTP Basic) en staging, et ils sont fermés en production. L'API refuse de démarrer si cette règle n'est pas respectée. Les appels GraphQL eux-mêmes ne sont pas bloqués.

## 6 ter. Les deux fronts

L'étape 2 crée les deux applications Next.js 16 avec le générateur `@nx/next`, et une bibliothèque `packages/ui` pour ce qu'elles partagent. À cette étape, chacune n'avait qu'une page d'accueil. Cette page est un composant serveur : c'est le serveur Next.js qui appelle `/api/v1/health/ready`, avec la fonction `checkApiHealth` ajoutée au client typé, puis qui affiche si l'API répond. L'adresse de l'API (`API_URL`) reste côté serveur, et le navigateur ne parle jamais à l'API. C'est ce qui permet au back-office de garder les jetons de session dans des cookies (voir la section suivante).

Next.js 16 a renommé `middleware.ts` en `proxy.ts`. Dans les deux fronts, il crée pour chaque requête un identifiant (`x-request-id`) que la page transmet à l'API. L'API l'écrit déjà dans son journal, donc on peut suivre une visite du navigateur jusqu'à la base. On ignore l'identifiant que pourrait envoyer le navigateur, pour qu'on ne puisse pas glisser de fausses valeurs dans nos journaux.

Les couleurs viennent des logos : vert `#3aab3f`, jaune `#f6d11f` et rouge `#d9262c`. On a calculé le contraste de chacune avec la formule des WCAG. Le rouge passe sur du blanc (4,93:1), mais pas le vert (2,97:1) ni le jaune (1,49:1). Le thème Tailwind ajoute donc des teintes plus foncées pour le texte, par exemple un vert à 5,50:1, et garde les couleurs du logo pour le décor. Il retire aussi toutes les couleurs par défaut de Tailwind : seules les couleurs vérifiées existent. Un test lit le fichier du thème, recalcule chaque association de texte et échoue si l'une passe sous 4,5:1. Il vérifie aussi que les couleurs de base sont bien celles du logo. Le détail est dans le README de `packages/ui`.

Le back-office ne doit jamais être indexé. Il a un `robots.txt` qui interdit tout, une balise `noindex, nofollow` sur chaque page, et l'en-tête `X-Robots-Tag` sur chaque réponse. Le `robots.txt` seul ne suffit pas : un moteur peut garder une adresse trouvée ailleurs sans lire la page, d'où les deux autres protections.

Les règles de frontières ont été complétées. Une application ne peut importer aucune autre application (tag `type:app`), et les projets de tests Playwright n'importent aucun projet (`type:e2e`). On a vérifié chaque règle avec des imports volontairement interdits. Cette vérification a montré qu'une règle écrite à l'étape précédente ne marchait pas : l'interdiction d'importer la base depuis un front visait `apps/web/**`, mais ESLint lit ce motif depuis le dossier de l'application, où il ne correspond à rien. La règle est maintenant exportée par la configuration racine et ajoutée dans celle de chaque front.

## 6 quater. Le parcours de rédaction dans le back-office

L'étape 3 rend le back-office utilisable : connexion, écrans obligatoires du compte, liste des articles, rédaction, relecture et publication. Tout passe par l'API existante, qu'on n'a presque pas touchée.

Le navigateur ne voit jamais de jeton. Le serveur Next.js sert de BFF (Backend For Frontend) : il reçoit les jetons de l'API à la connexion et les range dans trois cookies `HttpOnly`, `Secure` et `SameSite=Lax`, avec le préfixe `__Host-`. Les pages serveur lisent leurs données avec le jeton du cookie. Les composants client envoient leurs modifications à des route handlers sous `/bff`, dont une passerelle qui ne laisse passer qu'une liste courte de routes de l'API. On a préféré des route handlers aux Server Actions parce qu'on peut les appeler avec un simple `fetch`, et donc les tester avec MSW.

Le jeton d'accès ne vit que 15 minutes, alors le BFF le renouvelle tout seul 30 secondes avant la fin : `proxy.ts` le fait avant une page, et la passerelle avant un appel. Le jeton de renouvellement ne sert qu'une fois, et l'API ferme la session si un ancien jeton revient. Or un navigateur envoie souvent plusieurs requêtes en même temps, toutes avec le même cookie. Le BFF ne lance donc qu'un seul renouvellement par jeton et partage le résultat pendant 10 secondes. Un test lance trois requêtes simultanées et vérifie que l'API ne reçoit qu'une demande.

Avec des cookies, il faut se protéger des attaques CSRF, ce dont l'API n'avait pas besoin. Chaque requête qui modifie quelque chose doit venir de notre origine (en-têtes `Origin` et `Sec-Fetch-Site`) et porter un jeton dans l'en-tête `x-csrf-token`, égal à celui du cookie anti-CSRF. Le layout lit ce cookie sur le serveur et donne sa valeur aux formulaires. La connexion est protégée elle aussi, sinon un autre site pourrait connecter le navigateur à un compte de son choix. Les adresses de retour après la connexion sont limitées aux chemins du back-office, pour qu'un lien piégé ne renvoie pas vers un autre site.

L'API limite les tentatives de connexion par adresse IP. Vue de l'API, toutes les requêtes viennent du serveur Next.js : sans précaution, un seul utilisateur maladroit bloquerait tout le monde. Le BFF transmet donc l'adresse du visiteur avec le secret partagé `BFF_SHARED_SECRET`, que l'API vérifiait déjà.

Les écrans obligatoires suivent les codes d'erreur de l'API. Avec un mot de passe provisoire, toute page renvoie vers le changement de mot de passe, puis revient à la page demandée. Quand l'API exige la double authentification d'un administrateur (`MFA_A_ACTIVER`), la page renvoie vers son activation : QR code produit dans le navigateur (le secret ne part vers aucun service), premier code, puis dix codes de secours montrés une seule fois.

Le formulaire d'article utilise React Hook Form avec le schéma `createArticleSchema` de `@ortm/domain`, le même que l'API. La création envoie une clé d'idempotence, gardée après une coupure réseau pour que le nouvel essai ne crée pas un second article. La modification envoie la version lue : si quelqu'un a enregistré entre-temps, l'API répond 409 et une fenêtre propose de recharger. On prévient avant de quitter une page modifiée, et chaque bouton est désactivé pendant l'envoi. Les boutons d'action viennent d'une nouvelle fonction du domaine, `allowedArticleActions`, qui croise les actions possibles depuis le statut avec les permissions de `/auth/me`. La règle « qui peut modifier ce texte » est aussi passée dans le domaine (`canEditArticle`), et l'API l'utilise maintenant au lieu de sa propre copie : le front et l'API ne peuvent plus diverger. Les actions destructives demandent une confirmation, et un motif quand l'API en exige un.

## 6 quinquies. Le site public

L'étape 4 construit le portail public, en lecture seule. On y trouve la mise en page commune, l'accueil, les listes et les pages d'articles, les rubriques, les régions et les communiqués du Conseil des ministres.

Les données passent par GraphQL. Les requêtes du site sont écrites dans `packages/api-client/src/operations/site.graphql`, et GraphQL Code Generator produit pour chacune un document typé, avec le type exact de son résultat et de ses variables. Si l'API retire un champ dont le site a besoin, la compilation échoue avant la mise en ligne. On a choisi GraphQL pour le site parce qu'une page a souvent besoin de plusieurs listes à la fois : l'accueil lit les directs, les journaux du jour et les articles en une seule requête.

Les pages sont rendues en ISR (Incremental Static Regeneration) : Next.js construit une page une fois, la garde en cache, puis la reconstruit plus tard. Chaque appel à l'API porte des étiquettes (`articles`, `accueil`, `communiques`, `reglages`, `referentiels`) et une durée de vie, d'une minute pour l'accueil et de cinq minutes pour le reste. Quand la rédaction publie, dépublie ou archive un article, l'API appelle la route `POST /api/revalidate` du site avec la liste des contenus touchés. La route vérifie le secret partagé `REVALIDATE_SECRET`, valide la liste avec un schéma de `@ortm/domain` commun aux deux côtés, puis invalide les étiquettes. La page est reconstruite à la visite suivante. L'API fait le même appel après un communiqué, un changement de réglages, de rubrique ou de région, un journal télévisé, et quand un direct commence ou s'arrête. L'étape 5 a ajouté deux étiquettes, `audiovisuel` et `directs` (section 6 sexies). L'appel part après la transaction, sans être attendu, et il ne fait jamais échouer la publication : si le site ne répond pas, l'API écrit un avertissement et la durée de vie du cache prend le relais. Un test de bout en bout de l'API le vérifie avec un faux site qui répond 503.

Le build ne doit pas dépendre de l'API, qui n'est pas joignable en CI ni pendant la construction de l'image Docker. Pendant `next build` seulement, une API injoignable donne une page vide au lieu d'une erreur. Les étiquettes sont posées avant l'appel réseau, donc la page vide est reconstruite dès que l'API appelle `/api/revalidate`, ou à la fin de sa durée de vie. Les pages d'articles, de rubriques et de régions ne sont pas construites d'avance : chacune l'est à sa première visite. Hors du build, une erreur de l'API remonte. Next.js garde alors la dernière bonne version de la page, ou affiche une page d'erreur avec un bouton « Réessayer ».

Les listes gardent leurs filtres et leur numéro de page dans l'adresse. Les formulaires sont de simples formulaires GET, qui marchent sans JavaScript. Les valeurs sont nettoyées avant d'aller à l'API, et une adresse qui contient des champs vides ou des valeurs refusées est redirigée vers sa forme propre. Une même recherche a ainsi une seule adresse, ce qui aide aussi le cache. Ces pages sont rendues à chaque visite.

Vue de l'API, toutes les lectures du site viennent de la même adresse, celle du serveur Next.js. Or l'API limite chaque adresse à 240 requêtes par minute et par route : tout le public se serait partagé la limite d'une seule personne, et quatre recherches par seconde, sur tout le site, auraient suffi à bloquer la recherche pour tous. Les lectures du cache présentent donc le secret partagé `BFF_SHARED_SECRET`, sans adresse de visiteur. L'API reconnaît ainsi le serveur du site et lui donne un compteur et un plafond à part (`RATE_LIMIT_SERVER_PER_MINUTE`, 3000 par défaut). Ce secret ne change jamais, et ça compte : Next.js met les en-têtes dans la clé de son cache, et l'adresse de chaque visiteur aurait créé une copie du cache par personne. Les recherches, elles, ne se répètent presque jamais. Elles partent sans cache, avec l'adresse du visiteur, et l'API les compte pour lui : quelqu'un qui enchaîne les recherches est freiné sans bloquer les autres. Un faux secret ne donne rien, l'appel est alors compté pour son adresse. Un test de bout en bout de l'API vérifie ces cas avec des plafonds bas, et un test Playwright vérifie les en-têtes que le site envoie. Oublier ce secret au déploiement ramènerait le problème sans aucun message. L'API refuse donc de démarrer en ligne (staging et production) sans un `BFF_SHARED_SECRET` d'au moins 32 caractères, comme pour la double authentification ou la limitation de débit.

L'horloge de l'en-tête n'est calculée que dans le navigateur, avec `Intl.DateTimeFormat` et le fuseau de l'appareil, qu'elle affiche. Une page en cache montrerait sinon l'heure de sa construction. Le bandeau « À LA UNE » suit le critère WCAG 2.2.2 (« Mettre en pause, arrêter, masquer ») : un bouton placé avant les titres met le défilement en pause, le survol et le focus clavier l'arrêtent aussi, et rien ne bouge quand le système demande moins d'animations. Les titres y sont en double pour que la boucle ne se voie pas, mais la copie est cachée aux lecteurs d'écran et sortie de la tabulation.

Pour le référencement, chaque page a son titre, sa description et son adresse canonique. Les articles ont aussi leur carte Open Graph et des données structurées `NewsArticle` en JSON-LD. Le caractère `<` y est échappé, pour qu'un titre contenant `</script>` ne puisse pas injecter de HTML. Le plan du site liste les pages, les rubriques, les régions et tous les articles publiés. `robots.txt` n'ouvre le site qu'en production : une copie de démonstration ne doit pas apparaître dans les moteurs.

Les adresses de l'ancien site sont redirigées par `proxy.ts`. Pour une adresse qui n'appartient pas au nouveau site, il demande à l'API si elle a une nouvelle destination, et répond 301 ou 302. Les réponses, absences comprises, restent cinq minutes en mémoire, dans une table limitée à mille entrées pour qu'un robot ne la remplisse pas. L'API a 1,5 seconde pour répondre, et une panne laisse passer la requête. Une destination qui sortirait du site est refusée.

La lettre d'information du pied de page passe par une action serveur. Comme pour la connexion du back-office, le serveur Next.js transmet l'adresse du visiteur avec `BFF_SHARED_SECRET`, sinon la limite de l'API (cinq inscriptions par minute) compterait tous les visiteurs ensemble. Les pages de confirmation et de désinscription lisent le jeton après le `#` de l'adresse, que le navigateur n'envoie jamais au serveur, et attendent un clic : certains antivirus de messagerie ouvrent les liens tout seuls. Ces pages, prévues à l'étape 6, ont été faites ici parce que le pied de page en avait besoin.

L'accessibilité vise WCAG 2.2 AA. Chaque type de page passe dans axe-core pendant les tests Playwright, sur un ordinateur et sur un téléphone de 320 pixels de large, et le moindre défaut fait échouer la CI. axe ne voit qu'une partie des critères, alors d'autres tests suivent les parcours au clavier : lien d'évitement, pause du bandeau, formulaires avec leurs messages d'erreur. Un dernier test vérifie qu'aucune page ne défile de gauche à droite à 320 pixels (critère 1.4.10).

## 6 sexies. L'audiovisuel

L'étape 5 ajoute au site les journaux télévisés, les émissions, les radios, la rubrique Sport et les directs, et au back-office la régie des directs. L'API avait déjà presque tout. On lui a seulement ajouté de quoi servir les fronts : la lecture d'un direct par la régie (`GET /admin/lives/:id`), le flux continu des chaînes et la vignette des directs dans GraphQL, le filtre par chaîne des replays, et deux nouveaux contenus à rafraîchir sur le site, `audiovisuel` et `directs`. Ces ajouts ne cassent rien dans les contrats, ce que la CI vérifie avec oasdiff et graphql-inspector.

Les pages suivent les mêmes règles que celles des articles : données en GraphQL, cache ISR avec des étiquettes, filtres dans l'adresse avec une forme propre. Un journal, une émission, un épisode ou une chaîne enregistrés rafraîchissent les pages de l'audiovisuel. Chaque changement de statut d'un direct rafraîchit les pages des directs, et l'accueil quand le direct commence ou s'arrête, puisque son héros les montre. Ces pages ont une durée de vie de 30 secondes seulement, parce qu'une partie des changements vient de YouTube, constatée par la tâche de vérification de l'API. La page d'un direct se relit aussi toute seule toutes les 30 secondes tant que son statut peut changer, pour qu'un visiteur qui attend le début voie le lecteur arriver sans recharger. Le relevé s'arrête quand l'onglet est caché.

Le direct et son replay ont la même adresse, `/directs/<slug>`. La page montre d'abord l'annonce, puis le lecteur, puis « replay en préparation », puis le replay. Un lien partagé pendant le direct reste donc bon après. Le héros de l'accueil, qui ouvrait jusqu'ici le lecteur YouTube dans un nouvel onglet, mène maintenant à cette page, et un journal du jour mène à la page des journaux filtrée sur son jour et son créneau.

On a trois lecteurs. Les vidéos YouTube passent par `youtube-nocookie.com`, qui ne dépose pas de cookie de suivi avant la lecture. Les flux HLS passent par hls.js, qu'on importe avec `import()` seulement quand le navigateur ne sait pas lire le HLS tout seul : Safari le sait, et les pages sans flux HLS ne téléchargent jamais la bibliothèque (580 Ko, 180 Ko compressés). Le son passe par la balise `<audio>` du navigateur. Rien ne démarre seul : pas d'attribut `autoplay`, `preload="none"`, hls.js créé avec `autoStartLoad: false` pour qu'il ne télécharge rien avant le premier appui sur lecture, et `autoplay=0` pour YouTube. On a ajouté `autoplay=()` à l'en-tête `Permissions-Policy` du site : même un lecteur intégré ne peut pas lancer une lecture sans un geste de la personne. Dans les listes, le lecteur n'est mis dans la page qu'au clic sur l'image du journal ou de l'épisode. Une page de douze journaux chargerait sinon douze lecteurs YouTube. Ce choix est expliqué dans l'ADR 0013.

Quand un flux ne répond pas, le lecteur affiche « Flux indisponible », avec un bouton « Réessayer » et un lien vers les replays ou les émissions de la radio. Réessayer détruit l'instance de hls.js et en crée une neuve, parce qu'après une erreur fatale l'ancienne ne repart pas toujours proprement. Quand on change de page, le lecteur est nettoyé : hls.js est détruit, la balise est mise en pause, sa source est retirée, puis `load()` ferme la connexion. Sans ce nettoyage, une radio quittée continuerait à télécharger son flux. Un test Playwright garde une référence vers la balise audio, change de page sans recharger, puis vérifie qu'elle est à l'arrêt et sans source.

La régie du back-office suit les droits déjà prévus : `live:create` pour planifier et voir ses directs, `live:operate` pour la clé et les commandes, `live:manage` pour voir ceux des autres. Les commandes affichées viennent de la machine à états du domaine, la même que celle de l'API. La fiche d'un direct relit son état toutes les 10 secondes par le BFF, seulement quand l'onglet est visible : un direct lancé ou coupé depuis YouTube Studio, ou par un collègue, apparaît donc sans recharger. La clé de diffusion n'est demandée à l'API qu'au clic, et elle n'existe que dans la mémoire de la page, avec un bouton pour la copier et un autre pour la masquer. YouTube ne garde l'archive d'un direct que s'il dure moins de 12 heures. Dès 11 h 30, la fiche affiche une alerte qui demande de terminer le direct et d'en ouvrir un autre. Le seuil est calculé avec la fonction `isNearArchiveLimit` du domaine, que l'API utilise déjà pour son propre avertissement.

## 6 septies. L'institution et les réglages

L'étape 4 avait déjà fait la page des communiqués avec ses filtres, et l'inscription à la lettre d'information avec son double consentement : la case cochée, puis le lien reçu par courriel. L'étape 6 ajoute au site la page de chaque communiqué et les pages de la Direction générale. Elle ajoute surtout au back-office tout ce qui manquait pour gérer le site sans passer par la base : les communiqués, les documents de la Direction, les réglages du site, les comptes et leurs permissions, les redirections, le journal d'audit et la liste des abonnés.

Sur le site, `/direction` montre les trois derniers documents de chaque rubrique (appels d'offres, tarifs, anciens directeurs généraux), et chaque rubrique a sa page paginée. Chaque document est une carte avec son type, sa date de publication, sa date limite pour un appel d'offres, et un lien de téléchargement qui annonce le type et le poids du fichier avant le clic. Un appel d'offres affiche aussi le mot « Ouvert » ou « Clos » : la couleur ne porte jamais seule l'information. La date limite est écrite à l'heure de Bamako, quel que soit le fuseau du serveur. Ces pages ont leur propre étiquette de cache, `direction`, que l'API invalide à chaque document enregistré.

L'API avait déjà presque tout. Il lui manquait seulement de quoi lire les brouillons : le back-office ne pouvait lister les communiqués et les documents qu'à travers les routes publiques, qui ne montrent que ce qui est publié. On a ajouté quatre routes de lecture (`GET /admin/communiques`, `GET /admin/documents`, et leur version par identifiant), protégées par les mêmes permissions que l'écriture. Ce sont des ajouts : oasdiff ne voit aucun changement cassant dans le contrat.

Les pièces jointes des communiqués et les fichiers des documents sont téléversés en `PRIVE`. Avec un média public, l'adresse `/media/:id/content` aurait servi un appel d'offres encore en brouillon à qui devinait son identifiant. En privé, le fichier n'est servi que par l'adresse de téléchargement du communiqué ou du document, et seulement une fois celui-ci publié.

Chaque page du back-office vérifie la permission dont elle a besoin avec `can()` de `@ortm/domain`. Sans elle, une page « Accès refusé » nomme la permission manquante en clair. Next.js 16 propose bien `forbidden()` pour répondre 403, mais la fonction est encore expérimentale, alors on ne l'utilise pas. Les liens de la barre suivent les mêmes règles. Cacher un lien ne protège rien : c'est l'API qui refuse. Le back-office évite seulement les impasses, et il explique les limites de l'API avant l'envoi. Un compte de rang égal ou supérieur reste en lecture seule, seuls les rôles de rang inférieur sont proposés, et une permission qu'on n'a pas soi-même a sa case désactivée.

Les redirections ont reçu une règle de plus. Le site ne demande jamais à l'API de redirection pour ses propres adresses (`/articles`, `/direction`...). Une redirection depuis une de ces adresses ne serait donc jamais suivie. La liste de ces adresses était dans `proxy.ts` du site ; elle est maintenant dans `@ortm/domain` (`SITE_PATH_PREFIXES`), et le schéma des redirections refuse ces adresses, dans l'API comme dans le formulaire du back-office. En la déplaçant, on a vu que la liste du site avait oublié les adresses de l'étape 5 (`/journaux`, `/emissions`, `/directs`, `/radios`, `/sport`).

## 7. Les tests

On a quatre niveaux de tests. Les tests unitaires du domaine (30) vérifient les cycles, les permissions, la validation et la liste des adresses du site. Ceux de l'API (27) vérifient la configuration, le chiffrement, le nettoyage du HTML, les limites GraphQL, l'adaptateur YouTube avec des réponses simulées et l'appel de rafraîchissement du site. Ceux du client typé (15) vérifient les appels construits, la fonction `checkApiHealth` (API prête, en panne ou injoignable), l'envoi des requêtes GraphQL et la lecture de leurs erreurs, et, à la compilation, le refus des appels, des variables ou des tris qui ne respectent pas le contrat. Les tests de bout en bout (92) lancent l'application complète sur une vraie base PostgreSQL ; sept d'entre eux vérifient qu'une publication, un journal, un document de la Direction ou chaque étape d'un direct préviennent bien un faux site, et qu'un site en panne n'empêche pas de publier. Deux autres vérifient que les listes du back-office montrent les brouillons des communiqués et des documents, et qu'elles sont refusées sans la bonne permission. Enfin, la collection Postman (38 requêtes) se lance contre un serveur démarré.

Les fronts ont leurs propres tests. Avec Vitest et React Testing Library, les composants communs (26 tests, dont la vérification du contraste), le site (114) et le back-office (183) sont testés sans serveur, avec une API simulée. Avec Playwright, chaque front est compilé puis ouvert dans Chromium (110 tests pour le site, 28 pour le back-office). Ces tests utilisent une fausse API (`tools/fake-api.mjs`) au lieu de la vraie, qui aurait besoin de PostgreSQL. Pour le site, cette fausse API exécute les vraies requêtes GraphQL sur le contrat publié par l'API, avec des données de démonstration : une requête qui ne respecte plus le contrat échoue donc aussi dans ces tests. Elle peut simuler une panne ou changer le titre d'un article, ce qui permet de vérifier le rafraîchissement par `/api/revalidate`. Elle garde aussi le dernier identifiant de requête reçu : un test vérifie ainsi que l'identifiant créé par `proxy.ts` arrive bien jusqu'à l'API. Les tests du site passent par axe-core sur chaque type de page, sur ordinateur et à 320 pixels de large.

Les tests du back-office utilisent MSW (Mock Service Worker), qui intercepte les appels réseau et répond à la place du BFF ou de l'API. Une requête sans réponse prévue fait échouer le test, pour qu'aucun appel ne passe inaperçu. Ils couvrent le rendu, les interactions, la validation des formulaires, les erreurs de l'API (identifiants refusés, trop d'essais, réseau coupé, conflit 409, erreurs par champ) et les route handlers du BFF eux-mêmes : liste blanche, contrôle de l'origine et du jeton anti-CSRF, cookies `HttpOnly`, aucun jeton dans les réponses, un seul renouvellement pour plusieurs requêtes simultanées.

Le back-office a aussi un parcours Playwright sur la vraie API et une vraie base. Une journaliste change son mot de passe provisoire, rédige un article avec une illustration, rencontre un conflit avec un deuxième onglet et soumet l'article. Un éditeur l'approuve sans pouvoir le publier. Une administratrice active la double authentification, avec un code calculé par le test comme le ferait une application sur téléphone, puis publie. Elle se reconnecte ensuite avec un code de secours, qui ne marche pas une seconde fois. D'autres tests vérifient les cookies, le refus d'une requête sans jeton anti-CSRF ou venue d'un autre site, et le renouvellement d'un jeton disparu. Ce parcours a sa propre base, `ortm_admin_e2e_test`, pour pouvoir tourner en même temps que les tests de l'API. Depuis l'étape 5, un technicien de la régie y planifie aussi un direct, copie sa clé, le teste, le démarre et le termine, avec le fournisseur simulé (`LIVE_PROVIDER=fake`) : aucun appel ne part vers YouTube. Depuis l'étape 6, l'administratrice y change les réglages du site, publie un communiqué et un appel d'offres avec leur fichier, crée puis supprime une redirection, invite un compte et lui donne une permission datée, puis retrouve tout dans le journal d'audit. Les refus de permission y sont vérifiés de deux façons : l'éditeur et le technicien voient la page « Accès refusé », et des requêtes forgées avec un vrai jeton anti-CSRF passent le BFF mais sont refusées par l'API (permission manquante, élévation interdite, rang insuffisant).

La base de test doit avoir un nom qui finit par `_test`. Sans ça, les tests refusent de se lancer, pour ne jamais vider une autre base par erreur.

## 8. Le déploiement

L'image Docker est construite en plusieurs étapes. La dernière ne contient que l'application et ses dépendances de production, et elle tourne avec un utilisateur sans privilège. On l'a construite et lancée en local avec `docker-compose.yml`, qui enchaîne la base, les migrations et l'API.

Les deux fronts ont chacun leur image Docker. Elle est construite à partir de la sortie autonome de Next.js (`standalone`), qui ne garde que les fichiers vraiment utilisés : environ 420 Mo, sans `node_modules` complet. Dans `docker-compose.yml`, ils forment le profil `fronts`, sur les ports 3010 et 3011, et ils attendent que l'API soit prête. On a vérifié en local que les deux conteneurs joignent l'API du conteneur voisin. Une tâche de la CI construit les deux images et vérifie qu'elles démarrent. Leur hébergement en ligne (Vercel) est prévu à l'étape 10. Depuis l'étape 4, l'API du fichier `docker-compose.yml` prévient le site par le réseau Docker (`http://web:3000/api/revalidate`), et `render.yaml` demande le secret `REVALIDATE_SECRET`, à saisir aussi dans les variables du site.

Pour Render, le fichier `render.yaml` est réglé sur l'offre gratuite. Elle a des limites importantes, qu'on a vérifiées dans la documentation de Render : la base expire après 30 jours, le service s'endort après 15 minutes sans visite, et il n'y a ni commande de pré-déploiement ni shell. Les migrations passent donc au démarrage. La base n'a pas d'adresse publique, et le déploiement n'a lieu que si la CI GitHub est verte. Le détail est dans `docs/runbooks/deploiement-render.md`.

## 9. Les commentaires du code

Chaque instruction ou bloc de code a un commentaire en français, dans tous les fichiers qui acceptent les commentaires. Le format JSON les interdit, donc les fichiers `.json` (`package.json`, `nx.json`, les `tsconfig`) n'en ont aucun. Leurs explications sont dans les README : celui de la racine pour les fichiers communs, et celui de chaque projet pour les siens.

Au début, on avait quand même commenté `nx.json` et les `tsconfig`, parce que Nx et TypeScript l'acceptent. Mais l'éditeur affichait ces commentaires comme des erreurs, et les générateurs de Nx les effaçaient à chaque passage. Les README n'ont aucun de ces deux problèmes.

## 10. Les problèmes rencontrés

Le port 5432 était déjà pris par un PostgreSQL installé sur le poste. On a créé une instance propre au projet sur le port 5433, avec les outils de PostgreSQL déjà présents.

GraphQL plantait seulement dans les tests. Vitest chargeait la bibliothèque `graphql` en deux exemplaires, ce que Node.js ne fait pas. Un alias dans la configuration de Vitest a réglé le problème.

Les tests de bout en bout prenaient plus de quatre minutes. Le nettoyage de la base entre deux tests vidait aussi les données de référence, qu'il fallait recharger à chaque fois. Avec un nettoyage plus ciblé, on est descendu à une vingtaine de secondes.

L'audit des dépendances a signalé une faille importante dans `effect`, utilisée par la ligne de commande de Prisma. On a imposé la version corrigée dans `pnpm-workspace.yaml`.

En ajoutant le mode `staging`, une première version faisait que la production sans `APP_ENV` n'était plus protégée. Un test unitaire l'a détecté avant le commit, et on l'a corrigé.

Un fichier de workflow GitHub contenait un YAML invalide. La CI de la pull request l'a signalé et on l'a corrigé.

L'éditeur (Cursor) affichait des erreurs sur des fichiers de configuration qui fonctionnaient pourtant. `.prettierrc` était écrit en YAML, mais l'éditeur le lisait comme du JSON : il s'appelle maintenant `.prettierrc.yaml`. Les schémas de `package.json` et des `tsconfig` ne se chargeaient pas, parce que Cursor désactive leur téléchargement par défaut : `.vscode/settings.json` le réactive pour ce projet. Le schéma que l'éditeur appliquait à `codegen.yml` était lui-même invalide : la configuration de GraphQL Code Generator est passée en TypeScript (`codegen.ts`), et c'est maintenant TypeScript qui vérifie ses options.

Pendant l'étape 2, les tests et les essais ont révélé plusieurs problèmes avant la pull request.

Nx charge le fichier `.env` de la racine dans toutes les tâches. Ce fichier contient `NODE_ENV=development` pour l'API, et `next build` refuse alors de produire une version de production. Les cibles `build` et `start` des fronts imposent maintenant `NODE_ENV=production`.

Sous Windows, la sortie `standalone` de Next.js crée des liens symboliques, et Nx n'avait pas les droits pour les copier dans son cache (erreur 1314). Cette sortie n'est donc activée que dans les images Docker, avec la variable `NEXT_OUTPUT=standalone`.

Dans Docker, `next build` vérifie les types et a besoin des déclarations de `packages/ui`, qu'aucune tâche n'avait encore produites. Sur le poste, elles existaient déjà, donc on ne voyait rien. Le `build` des fronts attend maintenant la vérification des types de leurs bibliothèques. La CI aurait eu le même problème.

Next.js et React étaient d'abord déclarés dans les `dependencies` de la racine, pour que les outils de test les trouvent. En reconstruisant l'image de l'API, on a vu qu'elle était passée de 958 Mo à 1,47 Go : `pnpm deploy` y ajoutait ces paquets, alors que l'API ne s'en sert pas. Ils sont maintenant dans les `devDependencies` de la racine, et l'image est revenue à 969 Mo.

Nx ne crée pas de cible `typecheck` pour une application Next.js, parce que sa configuration TypeScript ne produit aucun fichier. On l'a ajoutée à la main.

Les tests Playwright ont trouvé un titre d'onglet faux : le modèle `%s · ORTM` du layout ne s'applique pas à une page du même dossier. La page d'accueil garde donc le titre par défaut.

L'étape 3 a aussi eu ses surprises.

Le parcours Playwright a trouvé une vraie faille. Le test remplissait le formulaire de mot de passe et cliquait avant que React ait pris la main sur la page. Le navigateur envoyait alors le formulaire lui-même, en GET, et les mots de passe se retrouvaient dans l'adresse, donc dans l'historique et les journaux. Une personne avec une connexion lente pouvait faire pareil. Les boutons d'envoi restent maintenant désactivés jusqu'à ce que React soit prêt, et les formulaires déclarent la méthode POST. Un test unitaire vérifie le HTML produit par le serveur.

MSW 3 a renommé une option : `onUnhandledRequest` est devenu `onUnhandledFrame`. TypeScript l'a signalé tout de suite.

Dans les tests, l'envoi d'un fichier par `fetch` échouait : le `FormData` de jsdom et le `fetch` de Node.js ne calculent pas la même taille du corps, et la requête est rejetée avant d'arriver à MSW. On teste donc la validation de l'illustration avec Vitest, et l'envoi réel avec Playwright.

Avec React Hook Form, une liste de cases à cocher où il n'y a qu'une seule case renvoie une chaîne au lieu d'un tableau. Les catégories passent donc par un composant contrôlé, qui gère toujours un tableau.

jsdom ne permet pas d'espionner `window.location.assign`. Les changements de page passent par une petite fonction `navigateTo`, que les tests remplacent.

Playwright compile ses fichiers de test en CommonJS, où `import.meta` n'existe pas. Le module d'outils du parcours utilise `__dirname` à la place.

La CI a refusé de construire l'image Docker du site. Pour connaître ses projets, Nx lit toutes les configurations Vitest, même celle du back-office quand on ne construit que le site. Cette configuration cherchait le paquet `server-only` dès sa lecture, alors que l'image du site n'installe pas les dépendances du back-office. Elle calcule maintenant seulement le chemin du fichier, sans chercher le paquet.

L'éditeur signalait des erreurs que la vérification en ligne de commande ne voyait pas : `Cannot find name 'node:fs'` dans `prisma.config.ts`, puis `Cannot find name 'describe'` dans les tests des deux fronts. Dans les deux cas, le fichier n'appartenait à aucun `tsconfig` que l'éditeur sait trouver. L'éditeur ne cherche que les fichiers nommés `tsconfig.json` et leurs références. Il vérifiait donc ces fichiers avec les options par défaut, où TypeScript 6 ne charge plus aucun type. Pour la base, un `tsconfig.prisma.json` couvre maintenant la configuration de Prisma et les peuplements. Pour les fronts, `tsconfig.json` ne fait plus que pointer vers `tsconfig.app.json` (le code, lu par Next.js grâce à `typescript.tsconfigPath`) et `tsconfig.spec.json` (les tests), comme dans les autres projets. On l'a vérifié en interrogeant directement le serveur TypeScript de l'éditeur : chaque fichier est rattaché au bon projet, sans erreur.

En local, la vérification des types du site échouait après un `next dev`. Le fichier `.next/dev/types/validator.ts`, généré par Next.js 16.5, importe des types pour les route handlers dès que le site a une icône (`icon.svg`), mais ne s'en sert jamais, et notre règle `noUnusedLocals` le refusait. La CI ne le voyait pas, parce que ce fichier n'existe qu'après un `next dev`. Ce seul fichier est maintenant exclu, et `next build` vérifie toujours les routes avec son propre fichier.

Pendant cette vérification, un test du back-office a échoué une fois sur une machine chargée. Il retenait la réponse du faux serveur pendant 100 ms pour voir le bouton désactivé, mais la réponse est arrivée avant la vérification. Les trois tests de ce genre attendent maintenant un signal du test au lieu d'un délai, et ils ont passé dix fois de suite.

Pendant l'étape 4, Nx a plusieurs fois repris d'anciens résultats de compilation de son cache, alors que les sources avaient changé : la vérification des types de l'API se plaignait d'un champ que le code contenait pourtant. Le processus résident de Nx (le « daemon ») gardait une image périmée des fichiers du dépôt. On l'a arrêté, on a supprimé les dossiers `dist` concernés et on a relancé les commandes avec `NX_DAEMON=false`. En cas de doute, c'est la première chose à essayer.

Les tests de bout en bout du site ont trouvé quatre vrais défauts. Le premier : React vide un formulaire après chaque envoi par une action serveur. Après un refus (case du consentement oubliée), l'adresse électronique avait disparu et la personne devait la retaper. L'action renvoie maintenant la saisie avec l'erreur, et le formulaire la reprend. Le deuxième : le bouton « Réinitialiser les filtres » change de page sans la recharger, et React gardait l'ancienne valeur des listes déroulantes. Le formulaire porte maintenant une clé tirée de l'adresse, et React le recrée quand l'adresse change. Le troisième : Next.js ne fusionne pas les objets imbriqués des métadonnées. Une page qui donne son propre `openGraph` efface celui de la mise en page, et `og:locale` disparaissait des articles. Les champs communs sont maintenant repris par chaque page. Le dernier : quand une page appelle `notFound()`, Next.js garde les métadonnées de la page et non celles de `not-found.tsx`, donc l'onglet d'un article absent portait le titre de l'accueil. Les pages donnent maintenant le titre « Page introuvable » quand le contenu manque.

Un test de `robots.txt` passait seul mais échouait dans la suite complète. Lancé par Nx, le serveur de test recevait le `.env` du poste, avec `APP_ENV=development`, et fermait le site aux moteurs. En CI, il n'y a pas de `.env`, donc le résultat dépendait de la machine. La configuration de Playwright fixe maintenant `APP_ENV=production` pour le serveur des tests.

Pendant les vérifications de l'étape 4, `api-client:typecheck` a échoué une fois sous Windows avec `EBUSY` sur un fichier de `dist`. Nx avait lancé en même temps le build et le typecheck de la bibliothèque, deux `tsc --build` qui écrivent les mêmes fichiers. Sous Windows, un fichier qu'on vient d'écrire peut rester verrouillé un instant, souvent par l'antivirus, et l'autre écriture échoue. Sous Linux, en CI, rien ne se voyait. Nx fait pourtant attendre le typecheck d'une bibliothèque jusqu'à la fin de son build. Mais `api-client` et `database` donnaient leur propre liste de dépendances, pour ajouter la génération de code, et cette liste avait remplacé celle de Nx : le lien avec `build` avait disparu. L'API avait le même problème, parce que son build est écrit à la main. Le typecheck de ces trois projets attend maintenant leur build. Après le build, `tsc` trouve le projet à jour et ne réécrit rien, donc la vérification ne coûte presque plus rien.

Dans Cursor, les fichiers CSS du site et de `packages/ui` affichaient « Unknown at rule @theme » et « Unknown at rule @source ». Ce n'était pas une erreur de build : Tailwind CSS 4 comprend ces directives, mais l'analyseur CSS de l'éditeur ne connaît que le CSS standard. L'extension Tailwind CSS règle le problème quand elle est installée, mais elle ne l'est pas forcément. On a donc préféré déclarer les directives de Tailwind à l'éditeur dans `.vscode/tailwind.css-data.json`, chargé par `css.customData`. On l'a vérifié avec le même moteur que l'éditeur (`vscode-css-languageservice`) : plus aucun avertissement sur les trois fichiers CSS, et une directive mal écrite reste signalée.

L'étape 5 a eu les siennes.

GraphQL Code Generator ne produisait plus rien, mais la commande réussissait. Sa configuration a l'option `silent: true`, qui cache aussi les erreurs. En la désactivant pour un essai, on a vu la cause : la requête d'une émission réutilisait le fragment `ProgramCard`, écrit pour le type `Program`, alors que l'API renvoie un `ProgramDetail`. GraphQL refuse de mélanger les deux. La requête liste maintenant ses champs elle-même.

La règle d'accessibilité `media-has-caption` exige une piste de sous-titres sur chaque balise `<audio>` et `<video>`. Un direct n'a pas de fichier de sous-titres à part : les sous-titres d'un flux HLS sont dans le flux et hls.js les affiche, et les épisodes ont leur transcription écrite sous le lecteur. On a donc désactivé la règle sur ces deux balises seulement, avec cette explication dans le code.

Dans les tests Vitest des lecteurs, jsdom écrivait « Not implemented: HTMLMediaElement's pause() method », alors que les tests passaient. Les tests remplacent `pause()` et `load()` par des espions, mais ils rendaient les vraies méthodes avant que les lecteurs soient démontés, et le nettoyage appelait alors celles de jsdom. Les lecteurs sont maintenant démontés avant.

Quatre tests Playwright du site ont échoué au premier passage, parce que leurs recherches étaient trop larges. Les titres du pied de page s'ajoutaient à ceux d'une liste d'émissions, et Next.js a sa propre zone `role="alert"` pour annoncer les changements de page. Les recherches se limitent maintenant à la zone principale de la page.

Pendant `next build`, un message `TypeError: fetch failed` apparaît parfois dans le journal, sans faire échouer le build. Il vient d'un appel à l'API qui se termine après que la page a déjà pris son contenu de secours (l'API n'est pas lancée pendant le build). On l'a vu deux fois sur quatre builds. Les pages produites sont les mêmes dans les deux cas.

Pendant l'étape 6, cinq problèmes sont apparus avant la pull request.

Après l'ajout de requêtes GraphQL pour la Direction, le site ne compilait plus : les nouveaux types manquaient dans `@ortm/api-client`, alors que la génération les avait bien produits. Le `build` du client avait été repris du cache de Nx. Les fichiers générés sont ignorés par Git, donc Nx ne les compte pas dans l'empreinte, et les fichiers `.graphql` n'étaient pas dans les entrées du `build`. Une nouvelle requête ne changeait donc rien à l'empreinte, et Nx rendait l'ancien `dist`. Les entrées du `build` et du `typecheck` contiennent maintenant les sources de la génération. La CI n'était pas touchée, parce qu'elle part d'un cache vide.

En écrivant le transfert du rôle de Super-Admin, on a vu qu'un mauvais mot de passe aurait déconnecté la personne. L'API répond alors 401 avec le code `REAUTHENTIFICATION`. Le BFF prenait tout 401 pour une session expirée : il renouvelait les jetons, renvoyait la demande (une tentative de plus, comptée par la limite de débit), puis effaçait les cookies. Il lit maintenant le code de l'erreur, et seul un vrai refus de session déclenche le renouvellement. Un test du BFF vérifie ce cas.

Dans jsdom, le nom accessible des liens de téléchargement collait « Télécharger » au titre du document, parce que l'espace était au début de la partie réservée aux lecteurs d'écran. Un vrai navigateur l'aurait peut-être gardé, mais rien ne le garantit : l'espace est maintenant en dehors de cette partie.

Le parcours Playwright a trouvé les deux derniers. Après l'ajout d'une permission datée, la fiche du compte affichait « Cette page ne peut pas s'afficher ». La fiche passait la date de fin à `formatDay`, qui attend un jour seul (« 2027-12-31 »), alors que l'API renvoie une date complète (« 2027-12-31T23:59:59.000Z »). La date construite était invalide, et `Intl.DateTimeFormat` lève alors une erreur. Les tests Vitest ne l'avaient pas vu, parce qu'aucun ne rendait la fiche avec une permission datée. Le libellé est maintenant fait par une fonction de `labels.ts`, testée avec une date au format de l'API.

L'autre défaut datait de l'étape 3, et le parcours de rédaction l'a montré une fois sur deux. Quand la journaliste soumet son article, le message « L'article est envoyé en relecture. » s'affiche, puis la page est relue. Elle n'a alors plus aucune action possible, et le bloc des actions renvoyait `null` dans ce cas : le message disparaissait avec lui. Le test passait seulement quand il lisait le message avant la fin du rechargement. Le bloc reste maintenant affiché tant qu'il a un message, et un test Vitest rejoue le cas.
