# Sauvegarder et restaurer la base

Une sauvegarde qu'on n'a jamais restaurée ne prouve rien. Ici, la sauvegarde est automatique et chiffrée, et un script refait toute la restauration pour vérifier qu'elle marche et mesurer le temps qu'elle prend.

## Comment ça marche

Chaque nuit à 02:30 (heure de Bamako), un petit conteneur (`tools/sauvegarde`) fait quatre choses :

1. `pg_dump` extrait toute la base ;
2. `age` chiffre le résultat au passage, si bien que la base n'est jamais écrite en clair sur le disque ;
3. `rclone` l'envoie dans un stockage S3 à part, puis relit sa taille pour vérifier qu'il est entier ;
4. il prévient Uptime Kuma. Si la sauvegarde échoue, ou si aucune nouvelle n'arrive pendant 25 heures, un courriel d'alerte part (voir [supervision et alertes](supervision-et-alertes.md)).

Le chiffrement utilise deux clés. La clé **publique** est sur le serveur et ne sait que chiffrer. La clé **privée** sert à relire, et elle n'est sur aucun serveur. Quelqu'un qui vole la machine ou le stockage ne peut donc rien lire. L'inverse est vrai aussi : **sans la clé privée, les sauvegardes sont perdues.**

## Mise en place

**Les clés.** Sur un poste sûr, une seule fois :

```bash
docker compose --profile sauvegarde build sauvegarde
docker compose --profile sauvegarde run --rm --no-deps sauvegarde age-keygen
```

La ligne `public key: age1...` va dans `BACKUP_AGE_RECIPIENT`. La ligne `AGE-SECRET-KEY-...` va dans le gestionnaire de mots de passe de l'ORTM et, imprimée, dans un coffre. On garde au même endroit `ENCRYPTION_KEY` de l'API : sans elle, une base restaurée marche, mais chaque compte doit refaire sa double authentification.

**Le stockage.** Il doit être séparé de celui des médias : un autre compartiment, une autre clé et, si possible, un autre compte ou un autre fournisseur. Si le compte des médias est piraté, les sauvegardes restent à l'abri. La clé a seulement le droit de lire et d'écrire dans ce compartiment. Dans les réglages du fournisseur, on ajoute :

- une règle de cycle de vie qui efface les fichiers de plus de 35 jours ;
- un verrou contre l'effacement pendant 30 jours (« bucket lock » chez Cloudflare R2). C'est la vraie protection contre un pirate qui aurait la clé.

Le script ne supprime jamais rien lui-même, exprès.

**Le lancement.** Les variables `BACKUP_*` sont décrites dans `.env.example`. Ensuite :

```bash
docker compose --profile sauvegarde up -d --build            # une sauvegarde par jour
docker compose --profile sauvegarde run --rm sauvegarde sauvegarder   # une sauvegarde tout de suite
```

En ligne, ce conteneur tourne sur la même petite machine qu'Uptime Kuma, pas sur Render (ses tâches planifiées sont payantes). `BACKUP_DATABASE_URL` est alors l'adresse externe de la base, et il faut ajouter l'adresse IP de cette machine à `ipAllowList` dans `render.yaml`. L'offre payante de Render fait aussi ses propres sauvegardes : elles sont pratiques, mais elles disparaissent avec le compte Render, donc elles ne remplacent pas celles-ci.

En local, on peut tout essayer avec Garage : `docker compose --profile stockage up -d`, puis `pnpm stockage:init`, qui crée aussi le compartiment `ortm-sauvegardes` et sa clé.

## Restaurer après un incident

1. Prévenir la rédaction, et couper l'API pour que personne n'écrive pendant ce temps.
2. Créer une base PostgreSQL 18 **vide**. On ne restaure jamais par-dessus l'ancienne : elle peut encore servir à comprendre. Le script refuse d'ailleurs une base qui contient déjà des tables.
3. Mettre la clé privée dans un fichier, par exemple `cle.txt`, sur la machine qui restaure.
4. Lancer la restauration de la dernière sauvegarde :

   ```bash
   docker compose --profile sauvegarde run --rm --no-deps \
     -v "$PWD/cle.txt:/cle.txt:ro" -e BACKUP_AGE_IDENTITY_FILE=/cle.txt \
     -e RESTORE_DATABASE_URL="postgresql://utilisateur:motdepasse@serveur:5432/base" \
     sauvegarde restaurer
   ```

   Pour une sauvegarde précise, on ajoute son nom à la fin, par exemple `2026/12/ortm-2026-12-23T023000Z.dump.age`. Sous Linux, `cle.txt` doit être lisible par le conteneur (`chmod 644`, le temps de l'opération).

5. Vérifier : `select max(created_at) from audit_logs` donne l'heure de la dernière action sauvegardée.
6. Mettre la nouvelle adresse dans `DATABASE_URL`, avec la **même** `ENCRYPTION_KEY`, et rallumer l'API. Elle doit répondre sur `/api/v1/health/ready`.
7. Effacer `cle.txt`, et noter l'incident.

Ce qui a été écrit après la dernière sauvegarde est perdu : au pire, une journée de travail. Les fichiers (photos, documents) ne sont pas dans cette sauvegarde. Ils sont dans le stockage des médias, qu'il faut protéger par sa propre règle de versions ou de copie.

## L'essai chronométré

```bash
pnpm sauvegarde:essai                     # 20 000 articles
pnpm sauvegarde:essai --articles 100000   # base plus grosse
```

Le script travaille dans des conteneurs jetables et ne touche pas à la base de développement. Il crée une base avec les vraies migrations, la remplit, la sauvegarde avec la vraie image, démarre un PostgreSQL neuf, restaure, puis compare le contenu de chaque table avec l'original. Il vérifie aussi les refus : une autre clé ne déchiffre rien, une base déjà remplie est refusée, et une sauvegarde qui échoue n'envoie rien. La CI le lance à chaque pull request, avec une base plus petite.

En ligne, on refait l'essai avec une vraie sauvegarde de production tous les trois mois, et on ajoute une ligne ici.

| Date       | Où                                     | Base                   | Fichier chiffré | Sauvegarder | Restaurer | Remise en service | Remarques                                                                  |
| ---------- | -------------------------------------- | ---------------------- | --------------- | ----------- | --------- | ----------------- | -------------------------------------------------------------------------- |
| 23/12/2026 | Poste de développement, Docker Desktop | 165 Mo, 240 189 lignes | 32,2 Mo         | 15 s        | 84 s      | 101 s             | Données d'essai. Les 32 tables sont identiques. Disque du poste assez lent |

« Remise en service » compte le démarrage d'un PostgreSQL neuf, la restauration et la comparaison. Lors d'un vrai incident, il faut ajouter le temps de s'en apercevoir, de sortir la clé privée du coffre et de créer la base chez l'hébergeur : on prévoit une heure.
