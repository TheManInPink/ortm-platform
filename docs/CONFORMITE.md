# Ce qui est fait, ce qui reste

Ce document compare la liste des attentes du projet avec ce qui existe vraiment dans le dépôt. « Fait » veut dire présent et vérifié par un test ou une exécution. « Partiel » veut dire commencé, avec ce qui manque expliqué juste à côté.

## Les grandes briques

| Brique                                                | État                          | Commentaire                                                                                                                                                                                              |
| ----------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend NestJS, REST, GraphQL, authentification, RBAC | Fait                          | 72 tests de bout en bout, 52 assertions Postman                                                                                                                                                          |
| Back-office Next.js 16                                | Partiel (PR #9)               | Application créée (ADR 0010), jamais indexée, avec une page d'accueil qui appelle l'API. La connexion et la rédaction arrivent à l'étape 3                                                               |
| Front-office Next.js 16                               | Partiel (PR #9)               | Application créée avec une page d'accueil qui appelle l'API. Le portail arrive à l'étape 4                                                                                                               |
| Docker et Compose                                     | Fait                          | Images de l'API et des deux fronts construites. La pile base + migrations + API + fronts (profil `fronts`) a été démarrée en local                                                                       |
| GitHub Actions                                        | Fait                          | CI sur chaque PR, plus un test de fumée manuel après déploiement                                                                                                                                         |
| Render                                                | Prêt, pas déployé             | Le Blueprint est écrit et vérifié dans la doc de Render. La création du compte et la liaison à GitHub vous reviennent                                                                                    |
| Stockage S3                                           | Fait (PR #22)                 | Cloudflare R2 en ligne, Garage en auto-hébergé (ADR 0014). URL signées pour les fichiers privés. Garage essayé en local avec Docker. Le compte R2 vous revient                                           |
| Redis et workers                                      | Fait sans Redis (PR #22)      | File de tâches pg-boss dans PostgreSQL (ADR 0015), pour l'antivirus et la lettre d'information, avec nouvelles tentatives et suivi dans le back-office                                                   |
| DNS, HTTPS, CDN, protection réseau                    | À faire                       | Dépend du domaine de l'ORTM. On recommande Cloudflare (offre gratuite) devant Vercel et Render                                                                                                           |
| Supervision et alertes                                | Fait (PR #23)                 | Erreurs dans GlitchTip, traces et mesures OpenTelemetry, Web Vitals, sondes Uptime Kuma avec une alerte essayée sur de vraies pannes, en local. La machine qui portera Uptime Kuma en ligne vous revient |
| Sauvegardes                                           | Fait (PR #23)                 | Chaque nuit, chiffrées, vers un stockage S3 séparé. Restauration complète essayée, chronométrée et rejouée en CI. Le compte de stockage et la garde de la clé privée vous reviennent                     |
| Postman, Swagger, GraphiQL, Vitest                    | Fait                          |                                                                                                                                                                                                          |
| Playwright                                            | Fait (PR #9)                  | Un projet de tests par front, lancé en CI dans Chromium. Les vérifications d'accessibilité avec axe arrivent à l'étape 4                                                                                 |
| Jest                                                  | Non retenu (décision validée) | Vitest fait le même travail et marche avec NestJS 12 en modules ES                                                                                                                                       |

## Règles Nx

| Attente                                                           | État                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tags `scope:web`, `scope:admin`, `scope:api`, `scope:shared`      | Fait (PR #2)                                                                                                                                                                                                                             |
| Tags `type:ui`, `type:data`, `type:domain`                        | Fait (PR #2), plus `type:app` pour les applications et `type:e2e` pour les tests Playwright (PR #9)                                                                                                                                      |
| Les fronts ne peuvent pas importer Prisma, la base ou les secrets | Fait : règle de frontières Nx, plus une interdiction directe de `@ortm/database`, `@prisma/*` et `pg`. La PR #9 a corrigé cette interdiction, qui ne s'appliquait pas, et vérifié chaque règle avec des imports volontairement interdits |
| Versions fixées et lockfile commun                                | Fait : un seul `pnpm-lock.yaml`, installé avec `--frozen-lockfile` en CI. Prisma est figé à la version exacte                                                                                                                            |

## Contrat REST

| Attente                                                   | État                                                                                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1`, JSON, OpenAPI                                  | Fait                                                                                                                                           |
| Pagination bornée                                         | Fait, et plus stricte que demandé : 50 éléments au maximum par page au lieu de 100                                                             |
| Tri autorisé                                              | Fait (PR #5) : paramètre `sort` à liste fermée sur chaque liste, y compris la pertinence pour la recherche                                     |
| Filtres documentés                                        | Fait : ils viennent des schémas Zod et apparaissent dans Swagger                                                                               |
| Erreurs uniformes avec code, message, requestId et champs | Fait, au format RFC 9457 (`code`, `detail`, `errors`, `requestId`)                                                                             |
| Statuts 400, 401, 403, 404, 409, 429                      | Fait et testé                                                                                                                                  |
| Statut 422                                                | Pas utilisé, par choix : toute donnée invalide renvoie 400, ce qui reste plus simple pour les clients. À revoir seulement si l’ORTM le demande |
| 500 sans trace d'exécution                                | Fait et testé                                                                                                                                  |

## Contrat GraphQL et intégration

| Attente                                            | État                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Erreurs avec `extensions.code`                     | Fait                                                                                                         |
| Pas de logique métier en double                    | Fait : les résolveurs appellent les mêmes services que REST                                                  |
| Swagger sur `/docs`, protégé hors développement    | Fait (PR #5) : mot de passe HTTP Basic en staging, fermé en production (l’API refuse de démarrer sinon)      |
| GraphQL sur `/graphql`, GraphiQL en dev et staging | Fait                                                                                                         |
| Postman avec des environnements sans secret        | Fait (PR #2)                                                                                                 |
| Les deux API marchent sans front                   | Fait                                                                                                         |
| Types clients générés depuis les schémas           | Fait (PR #5) : bibliothèque `@ortm/api-client`, types REST et GraphQL générés à chaque build                 |
| Ruptures de contrat détectées en CI                | Fait (PR #2)                                                                                                 |
| Le site public agrège avec GraphQL                 | Fait (PR #5) : accueil, réglages, émissions, documents, archives des communiqués, créneaux et page de direct |

## Étapes du projet

| Étape                                                           | État                                                                                                                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inventaire, UML, ERD, ADR                                       | Fait (PR #3)                                                                                                                                                              |
| Dépôt Nx, Git, Node LTS, lint, CI, Compose                      | Fait, y compris les deux applications Next.js (PR #9)                                                                                                                     |
| Articles et publication en REST et GraphQL                      | Fait côté API. Le parcours avec les écrans reste à faire (prompts 3 et 4)                                                                                                 |
| Chaînes, programmes, JT, épisodes, régions, directs             | Fait côté API, avec les données de référence                                                                                                                              |
| Communiqués, appels d'offres, réglages, médias                  | Fait côté API. L'invalidation du cache du site reste à faire (prompt 4)                                                                                                   |
| Direction, lettre d'information, redirections                   | Fait. Envoi de la lettre par la file de tâches et import de l'ancien site faits à l'étape 7 (PR #22)                                                                      |
| Staging, tests de charge et de sécurité, supervision, recette   | Supervision faite à l'étape 8 (PR #23). Le reste est à faire (prompts 9 et 10)                                                                                            |
| Tests CRUD, invalides, conflits, absents, permissions croisées  | Fait sur une vraie base PostgreSQL. L'expiration naturelle du jeton d'accès (15 minutes) n'a pas de test dédié                                                            |
| Publication planifiée, recherche, pagination, visibilité, audit | Fait et testé                                                                                                                                                             |
| Téléversements malveillants, secrets                            | Fait pour les fichiers (type réel, images réencodées sans métadonnées, antivirus ClamAV avant publication). La recherche de secrets (gitleaks) reste à ajouter (prompt 9) |
| CI verte, build, test de fumée                                  | Fait pour l'API. Les fronts sont compilés, testés et construits en image Docker à chaque PR. Leur test de fumée après déploiement viendra avec Vercel (prompt 10)         |
| Sauvegarde restaurée et chronométrée, alertes testées           | Fait en local (PR #23), avec `pnpm sauvegarde:essai` et `pnpm supervision:essai`. À refaire une fois en ligne, avec la vraie base et la vraie boîte aux lettres           |

## Livrables

| Livrable                                | Où le trouver                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| Dépôt GitHub, README, branches, PR      | https://github.com/TheManInPink/ortm-platform                                               |
| Diagrammes UML et ERD                   | `docs/conception/diagrammes.md` (et les images dans `docs/rapport-latex/figures`)           |
| Migrations et données de référence      | `packages/database/prisma`                                                                  |
| OpenAPI et schéma GraphQL               | `apps/api/contract`                                                                         |
| Collection et environnements Postman    | `postman/`                                                                                  |
| `.env.example`                          | racine du dépôt                                                                             |
| Dockerfile et Compose                   | `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/admin/Dockerfile`, `docker-compose.yml` |
| Workflows CI/CD                         | `.github/workflows`                                                                         |
| Runbooks                                | `docs/runbooks`                                                                             |
| Décisions d'architecture                | `docs/adr`                                                                                  |
| Rapport LaTeX                           | `docs/rapport-latex/rapport.tex` et `rapport.pdf`                                           |
| `pnpm test` qui regroupe tous les tests | Fait (`nx run-many -t test`), cibles listées dans le README                                 |
