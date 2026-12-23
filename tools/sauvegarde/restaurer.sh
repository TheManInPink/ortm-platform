#!/bin/sh
# Restaure une sauvegarde dans une base VIDE.
# Utilisation : restaurer [nom du fichier | derniere]
. /usr/local/lib/sauvegarde-commun.sh

# Base de destination, et fichier contenant la clé PRIVÉE (sortie du coffre-fort pour l'occasion).
exiger RESTORE_DATABASE_URL BACKUP_AGE_IDENTITY_FILE
preparer_coffre

# Fichier demandé, ou le plus récent (les noms se rangent par date).
nom="${1:-derniere}"
if [ "$nom" = derniere ]; then
  nom=$(rclone lsf --recursive --files-only "$coffre" | grep '\.dump\.age$' | sort | tail -n 1)
  [ -n "$nom" ] || { journal "Aucune sauvegarde dans le stockage" >&2; exit 1; }
fi

# Garde-fou : on n'écrit jamais par-dessus des données. Une base neuve n'a aucune table.
tables=$(psql "$RESTORE_DATABASE_URL" --no-align --tuples-only --command "
  SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')")
if [ "$tables" -ne 0 ]; then
  journal "La base de destination contient déjà $tables table(s) : restauration refusée" >&2
  exit 1
fi

# Téléchargement, déchiffrement et restauration à la suite, sans copie en clair sur le disque.
# « exit-on-error » : une restauration incomplète doit se voir.
debut=$(date -u +%s)
journal "Restauration de $nom"
rclone cat "$coffre/$nom" |
  age --decrypt --identity "$BACKUP_AGE_IDENTITY_FILE" |
  pg_restore --exit-on-error --no-owner --no-privileges --dbname "$RESTORE_DATABASE_URL"

# Statistiques recalculées, pour que les premières requêtes soient rapides.
psql "$RESTORE_DATABASE_URL" --quiet --command "ANALYZE"
journal "Restauration réussie en $(($(date -u +%s) - debut)) s"
