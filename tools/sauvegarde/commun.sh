# Partie commune aux scripts de sauvegarde et de restauration (lue avec « . »).

# On s'arrête à la première erreur, à la première variable oubliée, et dès qu'une commande d'une
# chaîne échoue (sans pipefail, un pg_dump en panne passerait pour une sauvegarde réussie).
set -eu
set -o pipefail
# Les fichiers créés ne sont lisibles que par ce compte.
umask 077

# Écrit une ligne datée dans le journal. Jamais de secret ici.
journal() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
}

# Arrête le script si une variable obligatoire manque.
exiger() {
  for nom in "$@"; do
    eval "valeur=\${$nom:-}"
    if [ -z "$valeur" ]; then
      journal "Variable $nom absente" >&2
      exit 2
    fi
  done
}

# Règle rclone avec les variables BACKUP_S3_* : la destination s'appelle « coffre ».
preparer_coffre() {
  exiger BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY
  export RCLONE_CONFIG_COFFRE_TYPE=s3
  # « Other » convient à tous les services compatibles S3 (Cloudflare R2, Garage...).
  export RCLONE_CONFIG_COFFRE_PROVIDER=Other
  export RCLONE_CONFIG_COFFRE_ENDPOINT="$BACKUP_S3_ENDPOINT"
  export RCLONE_CONFIG_COFFRE_REGION="${BACKUP_S3_REGION:-auto}"
  export RCLONE_CONFIG_COFFRE_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
  export RCLONE_CONFIG_COFFRE_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
  # La clé n'a pas le droit de créer un compartiment : on ne le vérifie donc pas.
  export RCLONE_CONFIG_COFFRE_NO_CHECK_BUCKET=true
  coffre="coffre:$BACKUP_S3_BUCKET"
}
