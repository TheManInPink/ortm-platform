# 0010. Trois applications : API, site public et back-office

Statut : acceptée (décembre 2026)

## Contexte

Au début, on pensait mettre l'administration dans le site public, sous /admin.

## Décision

On fera deux applications Next.js séparées (apps/web et apps/admin) en plus de l'API. Les règles Nx empêchent l'une d'importer le code de l'autre.

## Conséquences

Le back-office peut avoir son propre domaine, une politique de sécurité plus stricte et aucun cache public. Le code de l'administration n'est jamais envoyé aux visiteurs. Les composants communs iront dans une bibliothèque partagée.
