# Essayer les directs avec son propre compte YouTube

Cette procédure permet de tester toute la chaîne (création du direct, envoi avec OBS, fin, replay) avec un compte personnel, avant d'avoir les accès de l'ORTM. Les directs sont créés en « non répertorié » : seules les personnes qui ont le lien peuvent les voir.

Compter environ une heure la première fois, plus le délai d'activation de YouTube.

## 1. Activer les directs sur la chaîne

Sur https://www.youtube.com/features, vérifier que « Diffusions en direct » est activé. La première activation demande une vérification par téléphone et peut prendre **jusqu'à 24 heures**. Il est donc préférable de commencer par là.

## 2. Créer le projet Google Cloud

1. Aller sur https://console.cloud.google.com et créer un projet, par exemple « ortm-essai ».
2. Dans « API et services », activer **YouTube Data API v3**.
3. Configurer l'écran de consentement OAuth : type « Externe », nom de l'application, votre adresse. Ajouter votre propre adresse Gmail comme utilisateur test.
4. Créer un identifiant **ID client OAuth**, type **Application de bureau**.
5. Copier l'ID client et le secret dans `.env` :

```bash
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...
```

Attention : tant que l'application reste en mode « Test », Google fait expirer le jeton au bout de 7 jours. Pour un essai, ça suffit. Pour l'ORTM, il faudra passer l'application en production.

## 3. Récupérer le jeton

```bash
pnpm youtube:auth
```

Le navigateur s'ouvre. On se connecte avec le compte de la chaîne et on accepte. Le script écrit `YOUTUBE_REFRESH_TOKEN` dans `.env` sans l'afficher.

## 4. Lancer l'API avec le vrai fournisseur

Dans `.env` :

```bash
LIVE_PROVIDER=youtube
YOUTUBE_PRIVACY=unlisted
```

Puis `pnpm dev:api`.

## 5. Faire un direct

Avec Postman (dossier `4-Directs`) ou Swagger sur http://localhost:3333/docs, connecté en administrateur :

1. `POST /api/v1/admin/lives` avec un titre et une heure proche. Le direct apparaît aussitôt dans YouTube Studio.
2. `GET /api/v1/admin/lives/{id}/ingest` donne l'adresse du serveur et la clé.
3. Dans OBS : Paramètres, Stream, service « Personnalisé », coller l'adresse et la clé, puis « Démarrer le streaming ».
4. Attendre une dizaine de secondes, puis `POST /api/v1/admin/lives/{id}/start`. Si l'API répond `FLUX_ABSENT`, c'est qu'OBS n'envoie encore rien.
5. Vérifier la page publique : `GET /api/v1/lives/{slug}` doit renvoyer `isLive: true`.
6. `POST /api/v1/admin/lives/{id}/end`, puis arrêter OBS.
7. Le direct apparaît tout de suite dans `GET /api/v1/replays` avec « en cours de préparation ». Après quelques minutes de traitement chez YouTube, la tâche automatique le passe en `REPLAY_DISPONIBLE`.

## Problèmes fréquents

| Message                                   | Cause probable                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `YOUTUBE_AUTORISATION`                    | Jeton expiré (7 jours en mode Test) : relancer `pnpm youtube:auth`          |
| `YOUTUBE_REFUS (liveStreamingNotEnabled)` | Les directs ne sont pas encore activés sur la chaîne                        |
| `FLUX_ABSENT`                             | OBS n'envoie pas encore, ou la clé est mauvaise                             |
| `YOUTUBE_QUOTA`                           | Quota journalier atteint (10 000 unités par défaut), réessayer le lendemain |
| Replay qui reste « en préparation »       | Vidéo encore en traitement, ou intégration désactivée sur la chaîne         |

Une fois l'essai fini, on peut supprimer la vidéo dans YouTube Studio. Le site affichera alors « replay momentanément indisponible », ce qui est le comportement voulu.
