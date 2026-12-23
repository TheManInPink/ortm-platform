# Secrets et incidents

## Où sont les secrets

Aucun secret n'est dans le dépôt. En local, ils sont dans `.env` (ignoré par Git). En ligne, ils sont dans les variables d'environnement de Render et de Vercel. Le fichier `.env.example` liste les noms, sans les valeurs.

## Changer un secret

| Secret                           | Effet du changement                                                                                                    | Comment faire                                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `JWT_SECRET`                     | Tous les jetons d'accès deviennent invalides. Les utilisateurs se reconnectent grâce à leur session, sans rien perdre. | Nouvelle valeur aléatoire, redémarrage.                                                                                                                            |
| `ENCRYPTION_KEY`                 | Les secrets de double authentification ne peuvent plus être déchiffrés.                                                | À éviter. Si elle a fuité : nouvelle clé, puis chaque compte réactive sa double authentification.                                                                  |
| Mot de passe de la base          | L'API perd l'accès jusqu'à la mise à jour de `DATABASE_URL`.                                                           | Changer dans Render, puis mettre à jour la variable.                                                                                                               |
| `YOUTUBE_REFRESH_TOKEN`          | Plus de création de directs.                                                                                           | Révoquer l'accès dans le compte Google, puis `pnpm youtube:auth`.                                                                                                  |
| `BFF_SHARED_SECRET`              | L'API ne fait plus confiance à l'adresse IP transmise par le site.                                                     | Changer la valeur aux trois endroits en même temps : l'API, le site et le back-office.                                                                             |
| `SENTRY_DSN`                     | Les erreurs n'arrivent plus. Il ne permet pas de lire les erreurs, seulement d'en envoyer.                             | Créer une nouvelle clé dans le projet GlitchTip, désactiver l'ancienne, mettre à jour l'API et les deux fronts.                                                    |
| Clé du stockage des sauvegardes  | La sauvegarde échoue et l'alerte part.                                                                                 | Nouvelle clé chez le fournisseur, puis `BACKUP_S3_*` sur la machine de sauvegarde.                                                                                 |
| Clé privée des sauvegardes (age) | Avec elle et l'accès au stockage, on lit toute la base.                                                                | Nouvelle paire de clés, nouvelle clé publique dans `BACKUP_AGE_RECIPIENT`. Garder l'ancienne clé privée tant que d'anciennes sauvegardes existent, ou les effacer. |
| `BACKUP_HEARTBEAT_TOKEN`         | Quelqu'un pourrait faire croire que la sauvegarde a réussi.                                                            | Nouvelle valeur, puis `pnpm supervision:init`.                                                                                                                     |

## Si un secret a été publié par erreur

1. Le changer tout de suite, avant même de nettoyer le dépôt : une fois poussé sur un dépôt public, il faut le considérer comme connu.
2. Vérifier dans le journal d'audit (`/api/v1/admin/audit-logs`) et dans l'historique de connexion s'il y a eu des accès inhabituels.
3. Fermer les sessions des comptes concernés (suspension puis réactivation).
4. Noter l'incident : date, durée d'exposition, actions faites.

## Compte compromis

Suspendre le compte dans l'administration. Les sessions sont fermées et le jeton d'accès ne marche plus, tout de suite. Ensuite, regarder dans le journal d'audit ce que le compte a fait, puis lui envoyer un nouveau lien d'activation.
