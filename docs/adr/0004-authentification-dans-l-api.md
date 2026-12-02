# 0004. L'authentification dans l'API, pas dans Auth.js

Statut : acceptée (décembre 2026)

## Contexte

Le cahier des charges proposait NextAuth / Auth.js. Sa version 5 est toujours en bêta, et l'API doit aussi servir une future application mobile.

## Décision

L'API gère elle-même les comptes, les sessions et la double authentification. Elle délivre un jeton d'accès court et un jeton de renouvellement à usage unique. Le site Next.js jouera le rôle de BFF et gardera ces jetons dans des cookies HttpOnly.

## Conséquences

Les droits sont relus en base à chaque requête : une suspension ou une déconnexion prend effet tout de suite. Ça coûte une requête SQL par appel, ce qui reste raisonnable.
