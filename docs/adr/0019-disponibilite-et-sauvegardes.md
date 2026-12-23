# 0019. Uptime Kuma pour les alertes, sauvegardes chiffrées avec age

Statut : acceptée (décembre 2026).

## Contexte

Personne n'est prévenu si l'API tombe la nuit. Et la seule sauvegarde prévue était une commande à taper à la main, jamais essayée. La base contient des données personnelles (comptes, abonnés), donc une copie en clair dans un stockage serait une fuite en attente.

## Décision

**Disponibilité.** Uptime Kuma, libre et léger, surveille `/api/v1/health/ready`, la page d'accueil et la sauvegarde quotidienne. Ses réglages sont dans un script (`pnpm supervision:init`) et non dans des clics, pour pouvoir le réinstaller. Il doit tourner chez un autre hébergeur que la plateforme. Better Stack reste la solution de rechange si l'ORTM ne veut pas gérer de machine.

**Sauvegardes.** Un conteneur fait `pg_dump | age`, puis envoie le fichier avec rclone. On a choisi age plutôt que GPG : une seule clé publique d'une ligne, rien à configurer. Le serveur n'a que la clé publique. Le chiffrement proposé par les services S3 ne suffit pas : celui qui a la clé d'accès du stockage lit tout. Le stockage est séparé de celui des médias, avec sa propre clé, et c'est lui qui efface les vieux fichiers (règle de cycle de vie) et qui empêche leur suppression (verrou).

Le conteneur a sa propre boucle d'attente plutôt que cron, qui demanderait le compte root.

**Essais.** Deux scripts rejouent tout dans des conteneurs jetables : `pnpm sauvegarde:essai` (restauration complète et comparaison des données, lancé aussi en CI) et `pnpm supervision:essai` (vraies pannes et vrais courriels, en local).

## Conséquences

Il faut une petite machine de plus, chez un autre fournisseur. La clé privée est le point le plus fragile : si elle est perdue, toutes les sauvegardes le sont. Elle doit exister en deux exemplaires hors ligne. On peut perdre jusqu'à une journée de travail. Pour faire mieux, il faudrait la restauration à un instant précis (PITR), que l'offre payante de Render propose. Les fichiers du stockage S3 ne sont pas dans cette sauvegarde.
