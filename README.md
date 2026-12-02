# ORTM-PLATFORM

Plateforme numérique de l'Office de Radio et Télévision du Mali : diffusion audiovisuelle, gestion
éditoriale et publication institutionnelle. Monorepo **Nx**, **pnpm uniquement**.

| État       | Contenu                                                                       |
| ---------- | ----------------------------------------------------------------------------- |
| ✅ Livré   | Back-end : API REST + GraphQL, base de données, tests, CI, Docker, Postman    |
| ⏳ À venir | Front-end Next.js 16 (phase 2, voir [les propositions](docs/PROPOSITIONS.md)) |

## Démarrage (Windows, Linux, macOS)

Prérequis : Node.js 26 LTS (24.15+ accepté), pnpm 10, PostgreSQL 18 installé **ou** Docker.

```bash
pnpm install           # dépendances
pnpm env:setup         # crée .env avec des secrets aléatoires
pnpm db:start          # PostgreSQL privé au projet, port 5433
pnpm db:migrate        # crée les tables
pnpm db:seed           # rôles, régions, chaînes, catégories, Super-Admin
pnpm db:seed:demo      # (local) comptes journaliste / éditeur / admin de démonstration
pnpm dev:api           # API sur http://localhost:3333
```

Le mot de passe du Super-Admin est `SEED_ADMIN_PASSWORD` dans `.env` ; il doit être changé à la
première connexion.

| Adresse locale                              | Usage                            |
| ------------------------------------------- | -------------------------------- |
| `http://localhost:3333/docs`                | Swagger / OpenAPI                |
| `http://localhost:3333/graphql`             | GraphiQL                         |
| `http://localhost:3333/api/v1/health/ready` | État de l'API et de la base      |
| `pnpm db:studio`                            | Consultation de la base (Prisma) |

### pgAdmin

Ajouter un serveur : hôte `127.0.0.1`, port `5433`, utilisateur `ortm`, base `ortm_dev`, mot de passe
présent dans `DATABASE_URL` (`.env`).

## Plan des ports

| Port | Service                      | Remarque                                            |
| ---- | ---------------------------- | --------------------------------------------------- |
| 3000 | Site Next.js (phase 2)       |                                                     |
| 3333 | API NestJS                   |                                                     |
| 5432 | —                            | Laissé à un PostgreSQL déjà installé sur la machine |
| 5433 | PostgreSQL du projet         | Écoute uniquement sur 127.0.0.1                     |
| 5050 | pgAdmin (Docker, facultatif) | `docker compose --profile outils up -d`             |
| 8025 | Mailpit (Docker, facultatif) | Boîte aux lettres de test ; SMTP sur 1025           |

## Commandes de qualité

```bash
pnpm check             # lint + types + tests unitaires + compilation
pnpm test              # tests unitaires
pnpm test:e2e          # API complète sur la base ortm_test
pnpm postman           # collection Postman contre l'API lancée
pnpm affected          # uniquement les projets touchés par une modification
pnpm graph             # graphe des dépendances Nx
pnpm format            # mise en forme
```

## Organisation

```text
apps/api            API NestJS (REST, GraphQL, tâches planifiées)
  src/common        sécurité, erreurs, validation, idempotence
  src/infra         base, audit, courriel, stockage
  src/modules       modules métier (articles, directs, comptes…)
  src/graphql       schéma et protections GraphQL
  test              tests de bout en bout
packages/domain     règles métier pures et schémas Zod, partagés avec le futur site
packages/database   schéma Prisma, migrations, peuplement
postman             collection de recette versionnée
tools               scripts locaux
docs                rapport technique, propositions, rapport LaTeX
```

## Documentation

- [Rapport technique](docs/RAPPORT-TECHNIQUE.md) : pourquoi et comment, choix et alternatives.
- [Propositions](docs/PROPOSITIONS.md) : modifications recommandées et décisions attendues.
- [Rapport LaTeX](docs/rapport-latex/rapport.tex) : basé sur le modèle fourni.
