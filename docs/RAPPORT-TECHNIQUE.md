# Rapport technique

Ce rapport explique comment la plateforme est construite et pourquoi on a fait ces choix. Il a d'abord porté sur le back-end, puis sur les deux fronts à partir de l'étape 2. Les décisions importantes sont aussi détaillées une par une dans `docs/adr`.

## 1. Les versions

On voulait les dernières versions stables, mais sans conflit entre elles. On a relevé les versions dans le registre npm le 1er décembre 2026, et il a fallu faire quelques exceptions.

TypeScript 7 venait de sortir, mais Nx 24, les modules GraphQL et Swagger de NestJS et typescript-eslint n'acceptent pas encore plus que la 6.0. On est donc resté sur TypeScript 6.0.3.

Pour Prisma, l'étiquette « latest » de la ligne de commande pointait vers une version candidate de la 8, alors que le client était en 7.10.1. Comme les deux doivent avoir exactement la même version, on a figé les deux sur 7.10.1.

GraphQL 17 existe, mais beaucoup d'outils attendent encore la 16. On a pris la 16.15. Pour pnpm, on a gardé la version 10.33 installée sur le poste, qui est aussi celle du gabarit Nx 24.

Le reste est à jour : Node.js 26 LTS, Nx 24.1, NestJS 12.6, Zod 4, PostgreSQL 18, Vitest 5.

Pour les fronts (étape 2, relevé du 9 décembre 2026), on a pris Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.5, Playwright 1.65.2, React Testing Library 16.3 et jsdom 31. Le générateur de Nx installait Next.js 16.4 : on est passé à la 16.5.1, sortie deux jours plus tôt, qui respecte notre délai de 24 heures avant d'accepter une nouvelle version (`minimumReleaseAge`). Nx 24.1.1 venait aussi de sortir. On a gardé les greffons Nx en 24.1.0, parce qu'ils doivent tous avoir exactement la même version que `nx`, et qu'une montée de version de Nx mérite sa propre pull request.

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

Enfin, l'API refuse de démarrer en production si un réglage est dangereux (double authentification désactivée, adresse en HTTP, disque local, directs simulés). Le mode `staging`, utilisé pour les démonstrations, garde la sécurité mais permet les services simulés.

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

L'étape 2 crée les deux applications Next.js 16 avec le générateur `@nx/next`, et une bibliothèque `packages/ui` pour ce qu'elles partagent. Pour l'instant, chacune n'a qu'une page d'accueil. Cette page est un composant serveur : c'est le serveur Next.js qui appelle `/api/v1/health/ready`, avec la fonction `checkApiHealth` ajoutée au client typé, puis qui affiche si l'API répond. L'adresse de l'API (`API_URL`) reste côté serveur, et le navigateur ne parle jamais à l'API. Ce sera important pour le back-office, qui gardera les jetons de session dans des cookies à l'étape 3.

Next.js 16 a renommé `middleware.ts` en `proxy.ts`. Dans les deux fronts, il crée pour chaque requête un identifiant (`x-request-id`) que la page transmet à l'API. L'API l'écrit déjà dans son journal, donc on peut suivre une visite du navigateur jusqu'à la base. On ignore l'identifiant que pourrait envoyer le navigateur, pour qu'on ne puisse pas glisser de fausses valeurs dans nos journaux.

Les couleurs viennent des logos : vert `#3aab3f`, jaune `#f6d11f` et rouge `#d9262c`. On a calculé le contraste de chacune avec la formule des WCAG. Le rouge passe sur du blanc (4,93:1), mais pas le vert (2,97:1) ni le jaune (1,49:1). Le thème Tailwind ajoute donc des teintes plus foncées pour le texte, par exemple un vert à 5,50:1, et garde les couleurs du logo pour le décor. Il retire aussi toutes les couleurs par défaut de Tailwind : seules les couleurs vérifiées existent. Un test lit le fichier du thème, recalcule chaque association de texte et échoue si l'une passe sous 4,5:1. Il vérifie aussi que les couleurs de base sont bien celles du logo. Le détail est dans le README de `packages/ui`.

Le back-office ne doit jamais être indexé. Il a un `robots.txt` qui interdit tout, une balise `noindex, nofollow` sur chaque page, et l'en-tête `X-Robots-Tag` sur chaque réponse. Le `robots.txt` seul ne suffit pas : un moteur peut garder une adresse trouvée ailleurs sans lire la page, d'où les deux autres protections.

Les règles de frontières ont été complétées. Une application ne peut importer aucune autre application (tag `type:app`), et les projets de tests Playwright n'importent aucun projet (`type:e2e`). On a vérifié chaque règle avec des imports volontairement interdits. Cette vérification a montré qu'une règle écrite à l'étape précédente ne marchait pas : l'interdiction d'importer la base depuis un front visait `apps/web/**`, mais ESLint lit ce motif depuis le dossier de l'application, où il ne correspond à rien. La règle est maintenant exportée par la configuration racine et ajoutée dans celle de chaque front.

## 7. Les tests

On a quatre niveaux de tests. Les tests unitaires du domaine (23) vérifient les cycles, les permissions et la validation. Ceux de l'API (21) vérifient la configuration, le chiffrement, le nettoyage du HTML, les limites GraphQL et l'adaptateur YouTube avec des réponses simulées. Ceux du client typé (9) vérifient les appels construits, la fonction `checkApiHealth` (API prête, en panne ou injoignable) et, à la compilation, le refus des appels ou des tris qui ne respectent pas le contrat. Les tests de bout en bout (82) lancent l'application complète sur une vraie base PostgreSQL. Enfin, la collection Postman (38 requêtes) se lance contre un serveur démarré.

Les fronts ont leurs propres tests. Avec Vitest et React Testing Library, les composants communs (26 tests, dont la vérification du contraste), le site (7) et le back-office (10) sont testés sans serveur, avec une API simulée. Avec Playwright, chaque front est compilé puis ouvert dans Chromium (5 tests pour le site, 6 pour le back-office). Ces tests utilisent une petite fausse API (`tools/fake-api.mjs`) au lieu de la vraie, qui aurait besoin de PostgreSQL alors que les pages n'appellent qu'une route. La fausse API peut simuler une panne, et elle garde le dernier identifiant de requête reçu : un test vérifie ainsi que l'identifiant créé par `proxy.ts` arrive bien jusqu'à l'API.

La base de test doit avoir un nom qui finit par `_test`. Sans ça, les tests refusent de se lancer, pour ne jamais vider une autre base par erreur.

## 8. Le déploiement

L'image Docker est construite en plusieurs étapes. La dernière ne contient que l'application et ses dépendances de production, et elle tourne avec un utilisateur sans privilège. On l'a construite et lancée en local avec `docker-compose.yml`, qui enchaîne la base, les migrations et l'API.

Les deux fronts ont chacun leur image Docker. Elle est construite à partir de la sortie autonome de Next.js (`standalone`), qui ne garde que les fichiers vraiment utilisés : environ 420 Mo, sans `node_modules` complet. Dans `docker-compose.yml`, ils forment le profil `fronts`, sur les ports 3010 et 3011, et ils attendent que l'API soit prête. On a vérifié en local que les deux conteneurs joignent l'API du conteneur voisin. Une tâche de la CI construit les deux images et vérifie qu'elles démarrent. Leur hébergement en ligne (Vercel) est prévu à l'étape 10.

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
