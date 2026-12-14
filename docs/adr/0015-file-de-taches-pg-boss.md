# 0015. Une file de tâches avec pg-boss, dans PostgreSQL

Statut : acceptée (décembre 2026). Remplace en partie [0007](0007-pas-de-redis-pour-l-instant.md).

## Contexte

L'ADR 0007 repoussait la file de tâches à plus tard. Deux besoins sont arrivés à l'étape 7. L'envoi de la lettre d'information peut viser des milliers d'adresses : on ne peut pas le faire pendant la requête du back-office, et une panne du serveur de courriel ne doit faire perdre aucun envoi ni en doubler aucun. L'analyse antivirus d'un document prend du temps et dépend d'un démon qui peut être indisponible.

## Décision

On utilise pg-boss 12. Il range ses tâches dans un schéma `pgboss` de la base PostgreSQL existante : pas de Redis ni de Valkey à payer, sauvegarder et surveiller. Les tâches sont ajoutées dans la même transaction que les données (`fromPrisma`) : un numéro de la lettre existe avec sa tâche, ou pas du tout. Chaque file a ses règles : nombre d'essais, délai qui grandit à chaque essai, durée maximale.

Trois files existent : `media-analyse`, `lettre-preparation` et `lettre-envoi`. La lettre est envoyée par paquets de 50 adresses ; chaque adresse a sa ligne d'envoi (`newsletter_deliveries`), si bien qu'une relance ne renvoie jamais un courriel déjà parti. Le back-office montre l'état des files et les tâches abandonnées, et permet de les relancer (permission `jobs:manage`).

Les tâches régulières de l'ADR 0007 (publication planifiée, purge) restent des requêtes idempotentes lancées par `@nestjs/schedule` : elles marchent bien et n'ont pas besoin de reprise.

## Conséquences

La file tourne dans le processus de l'API, que l'on peut décharger plus tard sur une instance dédiée (`QUEUE_WORKERS_ENABLED=false` ailleurs). pg-boss ouvre ses propres connexions (`QUEUE_POOL_SIZE`, 3 par défaut) : il faut en tenir compte dans la limite de connexions de la base. Le schéma `pgboss` est créé et mis à jour par pg-boss lui-même au démarrage, pas par les migrations Prisma.
