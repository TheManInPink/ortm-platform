# 0003. Prisma 7 et PostgreSQL 18

Statut : acceptée (décembre 2026)

## Contexte

Il nous fallait des migrations versionnées et un accès typé à la base.

## Décision

On utilise Prisma 7.10.1, figé à la version exacte, avec PostgreSQL 18. Ce que Prisma ne sait pas exprimer (contraintes CHECK, déclencheurs, index de recherche) est écrit en SQL dans les migrations.

## Conséquences

L'étiquette « latest » de Prisma pointait vers une version candidate de la 8, donc on ne l'a pas prise. La CI vérifie que les migrations et le schéma ne divergent pas.
