#!/bin/sh
# Fait une sauvegarde par jour, à l'heure donnée par BACKUP_TIME (heure de Bamako, qui est aussi
# l'heure UTC ; 02:30 par défaut). Le conteneur reste allumé et attend. Une simple boucle suffit :
# cron demanderait le compte root.
. /usr/local/lib/sauvegarde-commun.sh

# Heure et minutes, sans zéro devant (« 08 » serait lu comme un nombre octal).
heure="${BACKUP_TIME:-02:30}"
if ! echo "$heure" | grep -Eq '^([01][0-9]|2[0-3]):[0-5][0-9]$'; then
  journal "BACKUP_TIME doit s'écrire HH:MM" >&2
  exit 2
fi
h=${heure%%:*}
m=${heure##*:}
decalage=$((${h#0} * 3600 + ${m#0} * 60))

# Docker arrête le conteneur avec ce signal : on sort tout de suite.
trap 'journal "Arrêt"; exit 0' TERM INT

while true; do
  # Prochain passage : aujourd'hui, ou demain si l'heure est passée.
  maintenant=$(date -u +%s)
  prochain=$((maintenant / 86400 * 86400 + decalage))
  [ "$prochain" -gt "$maintenant" ] || prochain=$((prochain + 86400))
  journal "Prochaine sauvegarde : $(date -u -d "@$prochain" +%Y-%m-%dT%H:%MZ)"
  # « wait » laisse passer le signal d'arrêt pendant l'attente, « sleep » seul le bloquerait.
  sleep $((prochain - maintenant)) &
  wait $!
  # Un échec est déjà journalisé et signalé à la sonde : on attend simplement le lendemain.
  sauvegarder || true
done
