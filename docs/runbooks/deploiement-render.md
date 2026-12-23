# Déployer l'API sur Render

Le fichier `render.yaml` à la racine décrit la base et l'API. Il est réglé sur l'offre gratuite, en mode `staging`.

## Ce que l'offre gratuite implique

On l'a vérifié dans la documentation de Render (décembre 2026) :

- la base PostgreSQL gratuite **expire 30 jours après sa création**, puis elle est supprimée après 14 jours de grâce, sans sauvegarde ;
- le service s'endort après 15 minutes sans visite et met environ une minute à se réveiller ;
- il n'y a ni commande de pré-déploiement ni shell. C'est pour ça que les migrations et les données de référence passent dans la commande de démarrage (les deux se relancent sans risque) ;
- le disque est effacé à chaque redémarrage, donc les fichiers téléversés ne restent pas. Pour les garder, il faut un stockage S3.

Pour une démonstration ou un rendu de cours, c'est suffisant. Pour la vraie production, voir la dernière partie.

## Première mise en ligne

1. Créer un compte sur https://render.com et le relier à GitHub.
2. « New », puis « Blueprint », puis choisir le dépôt `ortm-platform`, branche `main`.
3. Render lit `render.yaml` et demande les valeurs marquées `sync: false` :

| Variable                                                         | Valeur                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `ENCRYPTION_KEY`                                                 | résultat de `openssl rand -base64 32` (ou `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`) |
| `PUBLIC_API_URL`                                                 | l'adresse du service, par exemple `https://ortm-api.onrender.com`                                                        |
| `PUBLIC_WEB_URL` et `WEB_ORIGINS`                                | l'adresse du futur site Vercel, en HTTPS                                                                                 |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` | le Super-Admin créé au premier démarrage                                                                                 |
| `DOCS_USER` et `DOCS_PASSWORD`                                   | les identifiants demandés pour ouvrir Swagger et GraphiQL (12 caractères au moins pour le mot de passe)                  |
| `YOUTUBE_*`                                                      | à laisser vide tant que `LIVE_PROVIDER=fake`                                                                             |
| `SENTRY_DSN`                                                     | l'adresse d'envoi des erreurs, donnée par GlitchTip ou Sentry (vide : rien n'est envoyé)                                 |
| `OTEL_EXPORTER_OTLP_ENDPOINT` et `OTEL_EXPORTER_OTLP_HEADERS`    | le collecteur de traces et son jeton, par exemple Grafana Cloud (vide : éteint)                                          |

4. Valider. Le premier déploiement prend quelques minutes.

   Render crée lui-même `JWT_SECRET` et `BFF_SHARED_SECRET`. Recopiez la valeur de `BFF_SHARED_SECRET` (onglet « Environment » du service) dans les variables du site et du back-office sur Vercel. L'API refuse de démarrer en ligne sans ce secret. Si les fronts ne l'ont pas, l'API ne reconnaît pas leurs serveurs : tout le site partage alors la limite de débit d'un seul visiteur.

5. Ouvrir `https://<service>.onrender.com/api/v1/health/ready` : la réponse doit être `{"status":"ok"}`.
6. Sur GitHub, onglet « Actions », lancer le workflow **Smoke test** avec cette adresse.

Le Super-Admin doit changer son mot de passe et activer la double authentification à la première connexion : c'est obligatoire en ligne.

## Mises à jour

Le Blueprint utilise `autoDeployTrigger: checksPass` : Render redéploie à chaque fusion sur `main`, mais seulement si la CI GitHub est verte.

## Passer en production

- Base et service en offre payante (la base gratuite disparaît au bout de 30 jours).
- Remettre `preDeployCommand` pour les migrations et sortir le peuplement de la commande de démarrage.
- `APP_ENV=production`, puis renseigner S3, SMTP et YouTube : l'API refuse de démarrer sinon.
- Fermer Swagger et GraphiQL (`SWAGGER_ENABLED=false`, `GRAPHQL_INTROSPECTION=false`).
- Mettre en place les sauvegardes (voir `sauvegarde-restauration.md`) : ajouter l'adresse IP de la machine de sauvegarde à `ipAllowList`.
- Mettre en place les sondes et les alertes sur une machine hors de Render (voir `supervision-et-alertes.md`).
