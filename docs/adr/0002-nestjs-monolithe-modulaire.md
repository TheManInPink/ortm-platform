# 0002. NestJS en monolithe modulaire

Statut : acceptée (décembre 2026)

## Contexte

Le cahier des charges évoque des microservices et Kubernetes, mais l'équipe est petite et tout tient dans une seule base.

## Décision

L'API est une seule application NestJS découpée en modules (articles, directs, comptes...). Chaque module a son service et ses routes.

## Conséquences

On garde des transactions simples et un seul déploiement. Si un module devient trop lourd plus tard, on pourra l'extraire, parce qu'il ne parle aux autres qu'à travers leurs services.
