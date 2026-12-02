# 0007. Pas de Redis ni de file de messages au départ

Statut : acceptée (décembre 2026)

## Contexte

Le schéma proposé prévoit Redis et des workers.

## Décision

Pour l'instant, les tâches (publication planifiée, suivi des directs, purge) sont de simples requêtes SQL idempotentes lancées chaque minute. Deux instances en même temps ne publient pas deux fois.

## Conséquences

C'est un service de moins à payer et à surveiller. On ajoutera une vraie file (pg-boss ou BullMQ avec Valkey) quand l'envoi de la lettre d'information ou l'import de l'ancien site le demandera.
