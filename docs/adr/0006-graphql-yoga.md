# 0006. GraphQL avec Yoga

Statut : acceptée (décembre 2026)

## Contexte

On voulait une API GraphQL explorable avec GraphiQL, en plus de REST.

## Décision

On utilise GraphQL Yoga (licence MIT) avec le pilote NestJS officiel. Les résolveurs appellent les mêmes services que REST, avec les mêmes gardes.

## Conséquences

On a ajouté nos propres limites : profondeur, nombre de champs, nombre de champs racine et taille de la requête. L'introspection est fermée en production.
