# 0014. Stockage des fichiers : Cloudflare R2 en ligne, Garage en auto-hébergé

Statut : acceptée (décembre 2026)

## Contexte

Les photos, les communiqués et les documents de la Direction doivent survivre aux redéploiements, ce que le disque d'un service gratuit ne permet pas. Il faut un stockage compatible S3. Le cahier des charges citait MinIO. Or son édition libre est passée en mode maintenance en décembre 2025, n'est plus maintenue depuis février 2026, son dépôt est archivé, et aucune image ni binaire officiel n'est publié depuis octobre 2025. On ne peut pas bâtir un service public sur un logiciel sans correctifs de sécurité.

Certains fichiers sont privés (pièces jointes en brouillon, appels d'offres avant publication). Ils ne doivent jamais avoir d'adresse publique fixe.

## Décision

L'API parle S3 avec le SDK AWS v3, sans rien de propre à un fournisseur. En ligne, on utilise Cloudflare R2 : pas de frais de sortie, une offre gratuite suffisante pour démarrer, et un service géré. Si l'ORTM veut héberger ses fichiers lui-même, on utilise Garage (version 2.6), un stockage S3 libre, léger et maintenu, pensé pour quelques machines. Un profil Docker `stockage` lance Garage en local, et `pnpm stockage:init` crée le compartiment et la clé.

Les fichiers privés ne s'ouvrent que par une URL signée valable cinq minutes (`SIGNED_URL_TTL_SECONDS`). En S3, c'est une URL présignée du fournisseur, qui force le téléchargement (`attachment`). En stockage local, l'API signe elle-même le lien (HMAC avec une clé dérivée d'`ENCRYPTION_KEY`) et le sert sur `/api/v1/files/signed`. Les téléchargements publics (communiqués et documents publiés) redirigent aussi vers une URL présignée en S3 : l'API ne transporte plus les octets.

## Conséquences

On peut changer de fournisseur en changeant cinq variables. Les adresses de type « chemin » (`forcePathStyle`) sont utilisées dès qu'un `S3_ENDPOINT` est donné, ce que demande Garage. Les sommes de contrôle automatiques du SDK sont limitées au strict nécessaire, car tous les services compatibles S3 ne les acceptent pas. Un lien signé qui fuit reste utilisable jusqu'à son expiration : la durée courte limite ce risque. Garage ne fait pas de chiffrement côté serveur par défaut : en auto-hébergé, il faut un disque chiffré.
