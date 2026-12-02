# Ce qui est fait, ce qui reste

Ce document compare la liste des attentes du projet avec ce qui existe vraiment dans le dépôt. « Fait » veut dire présent et vérifié par un test ou une exécution. « Partiel » veut dire commencé, avec ce qui manque expliqué juste à côté.

## Les grandes briques

| Brique                                                | État                   | Commentaire                                                                                                             |
| ----------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Backend NestJS, REST, GraphQL, authentification, RBAC | Fait                   | 72 tests de bout en bout, 52 assertions Postman                                                                         |
| Back-office Next.js 16                                | À faire                | Pas commencé, comme prévu : le back-end passait d'abord. On propose une application séparée (ADR 0010)                  |
| Front-office Next.js 16                               | À faire                | Même raison                                                                                                             |
| Docker et Compose                                     | Fait                   | Image construite, pile base + migrations + API démarrée en local                                                        |
| GitHub Actions                                        | Fait                   | CI sur chaque PR, plus un test de fumée manuel après déploiement                                                        |
| Render                                                | Prêt, pas déployé      | Le Blueprint est écrit et vérifié dans la doc de Render. La création du compte et la liaison à GitHub vous reviennent   |
| Stockage S3                                           | Partiel                | Le code sait parler à tout service compatible S3, mais aucun n'est encore choisi ni configuré                           |
| Redis et workers                                      | Volontairement reporté | Les tâches actuelles tiennent en SQL (ADR 0007). Il faudra une file pour l'envoi de la lettre d'information et l'import |
| DNS, HTTPS, CDN, protection réseau                    | À faire                | Dépend du domaine de l'ORTM. On recommande Cloudflare (offre gratuite) devant Vercel et Render                          |
| Supervision et alertes                                | À faire                | Les journaux sont déjà en JSON avec un `requestId`, mais rien ne les collecte encore                                    |
| Sauvegardes                                           | Partiel                | La procédure est écrite, elle n'a pas encore été chronométrée                                                           |
| Postman, Swagger, GraphiQL, Vitest                    | Fait                   |                                                                                                                         |
| Playwright                                            | À faire                | Il sert surtout aux fronts                                                                                              |
| Jest                                                  | Non retenu             | Vitest fait le même travail et marche avec NestJS 12 en modules ES. Garder deux outils de test n'apporterait rien       |

## Règles Nx

| Attente                                                           | État                                                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Tags `scope:web`, `scope:admin`, `scope:api`, `scope:shared`      | Fait (PR #2)                                                                                                                          |
| Tags `type:ui`, `type:data`, `type:domain`                        | Fait (PR #2), plus `type:app` pour les applications                                                                                   |
| Les fronts ne peuvent pas importer Prisma, la base ou les secrets | Fait : règle de frontières Nx, plus une interdiction directe de `@ortm/database`, `@prisma/*` et `pg` dans `apps/web` et `apps/admin` |
| Versions fixées et lockfile commun                                | Fait : un seul `pnpm-lock.yaml`, installé avec `--frozen-lockfile` en CI. Prisma est figé à la version exacte                         |

## Contrat REST

| Attente                                                   | État                                                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1`, JSON, OpenAPI                                  | Fait                                                                                                                                                                |
| Pagination bornée                                         | Fait, et plus stricte que demandé : 50 éléments au maximum par page au lieu de 100                                                                                  |
| Tri autorisé                                              | À faire : chaque liste a aujourd'hui un ordre fixe. Prompt 1                                                                                                        |
| Filtres documentés                                        | Fait : ils viennent des schémas Zod et apparaissent dans Swagger                                                                                                    |
| Erreurs uniformes avec code, message, requestId et champs | Fait, au format RFC 9457 (`code`, `detail`, `errors`, `requestId`)                                                                                                  |
| Statuts 400, 401, 403, 404, 409, 429                      | Fait et testé                                                                                                                                                       |
| Statut 422                                                | Pas utilisé : toute donnée invalide renvoie 400. On propose de garder ce choix, plus simple pour les clients. Prompt 1 si l'ORTM préfère 422 pour les règles métier |
| 500 sans trace d'exécution                                | Fait et testé                                                                                                                                                       |

## Contrat GraphQL et intégration

| Attente                                            | État                                                                                                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erreurs avec `extensions.code`                     | Fait                                                                                                                                                       |
| Pas de logique métier en double                    | Fait : les résolveurs appellent les mêmes services que REST                                                                                                |
| Swagger sur `/docs`, protégé hors développement    | Partiel : fermé en production, mais ouvert sans mot de passe en staging. Prompt 1                                                                          |
| GraphQL sur `/graphql`, GraphiQL en dev et staging | Fait                                                                                                                                                       |
| Postman avec des environnements sans secret        | Fait (PR #2)                                                                                                                                               |
| Les deux API marchent sans front                   | Fait                                                                                                                                                       |
| Types clients générés depuis les schémas           | À faire. Prompt 1                                                                                                                                          |
| Ruptures de contrat détectées en CI                | Fait (PR #2)                                                                                                                                               |
| Le site public agrège avec GraphQL                 | Partiel : GraphQL couvre les articles, directs, journaux et communiqués, mais pas encore l'accueil, les émissions, les documents ni les réglages. Prompt 1 |

## Étapes du projet

| Étape                                                           | État                                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Inventaire, UML, ERD, ADR                                       | Fait (PR #3)                                                                                                   |
| Dépôt Nx, Git, Node LTS, lint, CI, Compose                      | Fait pour l'API. Les deux applications Next.js restent à générer (prompt 2)                                    |
| Articles et publication en REST et GraphQL                      | Fait côté API. Le parcours avec les écrans reste à faire (prompts 3 et 4)                                      |
| Chaînes, programmes, JT, épisodes, régions, directs             | Fait côté API, avec les données de référence                                                                   |
| Communiqués, appels d'offres, réglages, médias                  | Fait côté API. L'invalidation du cache du site reste à faire (prompt 4)                                        |
| Direction, lettre d'information, redirections                   | Fait côté API. File d'envoi et import de l'ancien site à faire (prompt 7)                                      |
| Staging, tests de charge et de sécurité, supervision, recette   | À faire (prompts 8 à 10)                                                                                       |
| Tests CRUD, invalides, conflits, absents, permissions croisées  | Fait sur une vraie base PostgreSQL. L'expiration naturelle du jeton d'accès (15 minutes) n'a pas de test dédié |
| Publication planifiée, recherche, pagination, visibilité, audit | Fait et testé                                                                                                  |
| Téléversements malveillants, secrets                            | Fait pour les fichiers. La recherche automatique de secrets dans le code (gitleaks) reste à ajouter (prompt 9) |
| CI verte, build, test de fumée                                  | Fait pour l'API. Le front viendra avec ses applications                                                        |
| Sauvegarde restaurée et chronométrée, alertes testées           | À faire (prompt 8)                                                                                             |

## Livrables

| Livrable                                | Où le trouver                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| Dépôt GitHub, README, branches, PR      | https://github.com/TheManInPink/ortm-platform                                     |
| Diagrammes UML et ERD                   | `docs/conception/diagrammes.md` (et les images dans `docs/rapport-latex/figures`) |
| Migrations et données de référence      | `packages/database/prisma`                                                        |
| OpenAPI et schéma GraphQL               | `apps/api/contract`                                                               |
| Collection et environnements Postman    | `postman/`                                                                        |
| `.env.example`                          | racine du dépôt                                                                   |
| Dockerfile et Compose                   | `apps/api/Dockerfile`, `docker-compose.yml`                                       |
| Workflows CI/CD                         | `.github/workflows`                                                               |
| Runbooks                                | `docs/runbooks`                                                                   |
| Décisions d'architecture                | `docs/adr`                                                                        |
| Rapport LaTeX                           | `docs/rapport-latex/rapport.tex` et `rapport.pdf`                                 |
| `pnpm test` qui regroupe tous les tests | Fait (`nx run-many -t test`), cibles listées dans le README                       |
