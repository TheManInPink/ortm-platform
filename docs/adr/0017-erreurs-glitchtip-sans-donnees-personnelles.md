# 0017. Les erreurs vont dans GlitchTip, sans donnée personnelle

Statut : acceptée (décembre 2026).

## Contexte

Une erreur 500 n'était visible que dans les journaux, et une erreur dans le navigateur d'un visiteur n'était visible nulle part. Il faut un outil qui les regroupe et prévient. Mais les SDK habituels envoient beaucoup de choses par défaut : adresse IP, navigateur, en-têtes, adresse complète de la page, parfois le corps de la requête. Le dépôt est public et les utilisateurs sont des agents de l'État et des citoyens : on ne veut rien de tout ça dans un outil tiers.

## Décision

On utilise GlitchTip. Il est libre, s'héberge avec une simple base PostgreSQL et reçoit les événements au format de Sentry : on peut passer à Sentry en changeant une adresse (`SENTRY_DSN`).

On n'installe pas `@sentry/nestjs` ni `@sentry/nextjs`. La bibliothèque `packages/observability` utilise seulement `@sentry/core`, sans aucune intégration automatique. Avant l'envoi, chaque événement est reconstruit à partir d'une liste fermée (nom de l'erreur, message nettoyé, pile, quelques étiquettes), et tout le reste est jeté. Chaque erreur porte le `requestId` qui est aussi dans les journaux et dans les traces.

Le navigateur ne parle pas à GlitchTip. Il envoie l'erreur à une route de son propre site, qui contrôle l'origine, limite le débit et transmet. Le SDK et le DSN ne sont donc jamais dans la page.

L'API signale les erreurs 500 et plus, pas les refus normaux (400, 403, 404...). Une tâche en échec n'est signalée qu'à son dernier essai.

## Conséquences

Une nouvelle information n'arrive dans GlitchTip que si on l'ajoute à la liste : c'est voulu, et un test vérifie qu'un courriel, une adresse IP et un navigateur n'y apparaissent jamais. On perd les « fils d'Ariane » et la relecture de session de Sentry. Les erreurs du navigateur montrent du code compressé, parce qu'on n'envoie pas encore les cartes de sources. Et le nettoyage ne reconnaît pas un nom propre dans un message : nos messages d'erreur ne doivent jamais en contenir.
