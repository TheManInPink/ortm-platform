# Sauvegarder et restaurer la base

Une sauvegarde qu'on n'a jamais restaurée ne prouve rien. Cette procédure sert à faire les deux, et à mesurer le temps que prend une restauration.

## Faire une sauvegarde

Avec les outils PostgreSQL 18 installés en local :

```bash
pg_dump --format=custom --no-owner --file=ortm-AAAA-MM-JJ.dump "$DATABASE_URL"
```

Le format `custom` est compressé et permet de restaurer une seule table si besoin. Le fichier contient des données personnelles (comptes, abonnés) : il doit être chiffré et ne jamais être versionné.

En production, la sauvegarde doit être automatique. L'offre payante de Render en fait chaque jour. Sinon, une tâche planifiée peut lancer la commande ci-dessus et envoyer le fichier vers un stockage S3 séparé, avec une durée de conservation.

## Restaurer dans un environnement isolé

On ne restaure jamais par-dessus la base de production pour un essai. On utilise la base Docker du projet :

```bash
docker compose up -d postgres
time pg_restore --clean --if-exists --no-owner \
  --dbname="postgresql://ortm:$POSTGRES_PASSWORD@127.0.0.1:5434/ortm" ortm-AAAA-MM-JJ.dump
```

Puis on vérifie :

```bash
psql "postgresql://ortm:$POSTGRES_PASSWORD@127.0.0.1:5434/ortm" \
  -c "select count(*) from articles" -c "select max(created_at) from audit_logs"
```

## Noter le résultat

À chaque essai, on note dans ce fichier la date, la taille de la sauvegarde, la durée de restauration (le `time`) et les problèmes rencontrés. Ces mesures donnent le temps réel de remise en service en cas d'incident.

| Date        | Taille | Durée | Remarques |
| ----------- | ------ | ----- | --------- |
| à compléter |        |       |           |
