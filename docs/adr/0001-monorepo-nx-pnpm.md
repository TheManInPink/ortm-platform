# 0001. Un monorepo Nx avec pnpm

Statut : acceptée (décembre 2026)

## Contexte

On a trois applications qui partagent des règles (API, site public, back-office) et deux bibliothèques. Les mettre dans des dépôts séparés nous aurait obligés à publier des paquets à chaque changement.

## Décision

On utilise un seul dépôt géré par Nx, avec pnpm comme seul gestionnaire de paquets. Un script refuse npm et yarn à l'installation.

## Conséquences

Nx ne relance que ce qui est touché par une modification (nx affected) et vérifie les dépendances entre projets avec ESLint. En contrepartie, il faut apprendre ses conventions et sa configuration.
