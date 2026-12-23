#!/bin/sh
# Fait une sauvegarde complète : pg_dump, chiffrement, envoi, vérification.
# La base n'est jamais écrite en clair sur le disque, et rien n'est envoyé si pg_dump échoue.
. /usr/local/lib/sauvegarde-commun.sh

# Base à sauvegarder et clé PUBLIQUE de chiffrement. La clé privée n'est pas sur cette machine :
# quelqu'un qui la vole ne peut lire aucune sauvegarde.
exiger BACKUP_DATABASE_URL BACKUP_AGE_RECIPIENT
preparer_coffre

# Heure de début, et nom du fichier rangé par année et par mois.
debut=$(date -u +%s)
nom="$(date -u +%Y/%m)/ortm-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
fichier=$(mktemp /travail/sauvegarde.XXXXXX)

# Prévient la sonde (Uptime Kuma ou autre) que la sauvegarde a réussi (up) ou échoué (down).
# Sans nouvelle pendant plus d'un jour, la sonde donne l'alerte d'elle-même.
prevenir() {
  [ -n "${BACKUP_HEARTBEAT_URL:-}" ] || return 0
  # On garde l'adresse sans ses paramètres, puis on ajoute les nôtres.
  wget -q -T 10 -O /dev/null "${BACKUP_HEARTBEAT_URL%%\?*}?status=$1&msg=$2&ping=$3" ||
    journal "La sonde n'a pas répondu"
}

# Quoi qu'il arrive : fichier temporaire effacé, et sonde prévenue en cas d'échec.
terminer() {
  code=$?
  rm -f "$fichier"
  if [ "$code" -ne 0 ]; then
    journal "Sauvegarde ÉCHOUÉE (code $code)" >&2
    prevenir down echec 0
  fi
}
trap terminer EXIT

# 1. Extraction au format « custom » (compressé), chiffrée au vol.
journal "Extraction et chiffrement"
pg_dump --format=custom --no-owner --no-privileges "$BACKUP_DATABASE_URL" |
  age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$fichier"
taille=$(stat -c %s "$fichier")

# 2. Envoi. rclone compare lui-même l'empreinte du fichier reçu.
journal "Envoi de $nom ($taille octets)"
rclone copyto --s3-no-check-bucket "$fichier" "$coffre/$nom"

# 3. Relecture de la taille dans le stockage : le fichier est bien là, et entier.
recue=$(rclone size --json "$coffre/$nom" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')
if [ "$recue" != "$taille" ]; then
  journal "Taille reçue différente : $recue au lieu de $taille" >&2
  exit 1
fi

# Fin.
duree=$(($(date -u +%s) - debut))
journal "Sauvegarde réussie : $nom, $taille octets, $duree s"
prevenir up OK "$((duree * 1000))"
