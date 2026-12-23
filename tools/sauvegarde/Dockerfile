# Image de sauvegarde de la base : pg_dump, chiffrement (age) et envoi vers S3 (rclone).
# Commande : docker build -t ortm-sauvegarde tools/sauvegarde
# Sans argument, elle attend l'heure prévue et fait une sauvegarde par jour. On peut aussi lancer
# « sauvegarder » (tout de suite) ou « restaurer ». Mode d'emploi :
# docs/runbooks/sauvegarde-restauration.md

# Outils PostgreSQL de la même version majeure que la base (un pg_dump plus ancien refuserait).
FROM postgres:18-alpine
# Chiffrement et client S3, pris dans les paquets signés d'Alpine.
RUN apk add --no-cache age rclone
# Scripts, sans l'extension pour des commandes simples à taper.
COPY --chmod=755 sauvegarder.sh /usr/local/bin/sauvegarder
COPY --chmod=755 restaurer.sh /usr/local/bin/restaurer
COPY --chmod=755 planifier.sh /usr/local/bin/planifier
COPY --chmod=644 commun.sh /usr/local/lib/sauvegarde-commun.sh
# rclone est entièrement réglé par des variables d'environnement : aucun fichier de réglages.
ENV RCLONE_CONFIG=/dev/null
# Compte sans privilège (celui de l'image PostgreSQL), qui peut écrire dans son dossier.
RUN mkdir -p /travail && chown postgres:postgres /travail
WORKDIR /travail
USER postgres
# On remplace le démarrage de l'image PostgreSQL : ici, aucun serveur ne tourne.
ENTRYPOINT []
CMD ["planifier"]
