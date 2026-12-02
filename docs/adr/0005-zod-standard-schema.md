# 0005. Zod pour toute la validation

Statut : acceptée (décembre 2026)

## Contexte

NestJS utilise souvent class-validator, mais le site aura besoin des mêmes règles dans ses formulaires.

## Décision

Les schémas Zod sont écrits une seule fois dans packages/domain. NestJS 12 les applique directement (Standard Schema) et Swagger les documente sans travail en plus.

## Conséquences

On a abandonné nestjs-zod, qui ne déclare pas encore NestJS 12. On n'en a de toute façon plus besoin.
