# Supervision et alertes

Cette procédure dit où regarder quand quelque chose ne va pas, et comment installer les outils qui nous préviennent.

## Une alerte est arrivée : que faire

| Courriel reçu                     | Ce que ça veut dire                                             | Première chose à faire                                                                                                                                                            |
| --------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API et base de données` en panne | L'API ne répond plus, ou elle répond mais ne joint plus sa base | Ouvrir `/api/v1/health/live`. S'il répond, le problème vient de la base : regarder son état chez l'hébergeur. Sinon, lire les journaux de l'API et revenir au dernier déploiement |
| `Site public (accueil)` en panne  | La page d'accueil ne répond plus, ou ce n'est plus notre page   | Regarder le dernier déploiement du site. Si l'API est aussi en panne, commencer par elle                                                                                          |
| `Sauvegarde quotidienne` en panne | La sauvegarde a échoué, ou n'a pas tourné depuis 25 heures      | Lire le journal du conteneur (`docker compose logs sauvegarde`), corriger, puis relancer `sauvegarder`                                                                            |

Le site peut rester debout quand l'API tombe : ses pages sont en cache. C'est voulu, et c'est pour ça que les deux sont surveillés séparément.

## Suivre une erreur d'un bout à l'autre

Chaque requête a un identifiant, le `requestId`. Une personne qui voit une page d'erreur peut donner la « Référence de l'incident » affichée. On la cherche dans GlitchTip (étiquette `digest`), et on y trouve :

- `requestId` : à chercher dans les journaux (`requestId`) et dans les traces (attribut `ortm.request_id`) ;
- `traceId` : ouvre directement la trace de la requête ;
- `apiRequestId` : pour une page du site mise en cache, l'identifiant de l'appel que l'API a refusé.

## Les erreurs : GlitchTip

GlitchTip est libre et reçoit les événements au format de Sentry. En local :

```bash
docker compose --profile erreurs up -d    # http://localhost:8000
```

`GLITCHTIP_SECRET_KEY` doit être dans `.env`. On crée un compte, une organisation et un projet, puis on copie le DSN du projet dans `SENTRY_DSN` (et dans `DOCKER_SENTRY_DSN` pour les conteneurs, avec `glitchtip:8000` à la place de `localhost:8000`). En ligne, le DSN va dans les variables de l'API sur Render et des deux fronts sur Vercel. Un seul projet suffit : l'étiquette `service` vaut `api`, `web` ou `admin`.

Rien de personnel n'est envoyé. La liste exacte est dans le [README de `packages/observability`](../../packages/observability/README.md).

## Les traces et les mesures : OpenTelemetry

L'API envoie ses traces et ses mesures à n'importe quel collecteur OpenTelemetry. En local, une seule image contient le collecteur et Grafana :

```bash
docker compose --profile traces up -d     # Grafana sur http://localhost:3013
```

Puis `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` dans `.env`, et on relance l'API. Dans Grafana, « Explore » donne les traces (Tempo) et les mesures (Prometheus).

| Mesure                         | Ce qu'elle dit                                                        |
| ------------------------------ | --------------------------------------------------------------------- |
| `http.server.request.duration` | durée des réponses, par route et par statut                           |
| `ortm.web_vitals.duration`     | vitesse vue par les visiteurs (LCP, INP, FCP, TTFB), par type de page |
| `ortm.web_vitals.layout_shift` | pages qui bougent pendant le chargement (CLS)                         |
| `ortm.queue.jobs`              | tâches en attente, en cours ou abandonnées dans la file               |
| `nodejs.eventloop.delay.*`     | API surchargée                                                        |

En ligne, l'offre gratuite de Grafana Cloud suffit pour commencer. L'adresse et le jeton vont dans `OTEL_EXPORTER_OTLP_ENDPOINT` et `OTEL_EXPORTER_OTLP_HEADERS`. `render.yaml` ne garde qu'une trace sur dix. Les mesures, elles, comptent toutes les requêtes.

## La disponibilité : Uptime Kuma

Trois sondes sont créées par un script : l'API avec sa base (`/api/v1/health/ready`), la page d'accueil du site (qui doit contenir « ORTM ») et la sauvegarde quotidienne, qui appelle elle-même après chaque passage.

```bash
docker compose --profile supervision up -d
pnpm supervision:init                     # relançable sans risque
```

L'interface est sur http://localhost:3012, et les courriels d'alerte arrivent dans Mailpit, sur http://localhost:8025. Les réglages sont dans `.env.example`, partie « Disponibilité ». Un `.env` créé avant l'étape 8 ne les a pas : il faut les ajouter.

Une mesure est prise chaque minute. Après un échec, deux nouveaux essais sont faits à 20 secondes d'intervalle, puis l'alerte part. Une coupure de quelques secondes ne réveille donc personne. Tant que la panne dure, un rappel est envoyé toutes les 30 minutes.

**En ligne, Uptime Kuma doit être ailleurs.** S'il tourne chez le même hébergeur que l'API, il tombe avec elle et personne n'est prévenu. Une petite machine chez un autre fournisseur suffit (1 Go de mémoire), avec la sauvegarde à côté. On y met les vraies adresses dans `MONITOR_API_URL` et `MONITOR_WEB_URL`, et un vrai serveur SMTP dans `ALERT_SMTP_*`. Si l'ORTM ne veut pas gérer cette machine, Better Stack fait la même chose en service hébergé, avec les mêmes deux adresses et une sonde « heartbeat » pour la sauvegarde.

## L'essai des alertes

```bash
pnpm supervision:essai
```

Le script démarre la vraie API, le vrai site, une base et Uptime Kuma dans des conteneurs jetables, applique `supervision:init`, puis coupe vraiment la base et le site. Il attend les courriels, rallume tout et attend les courriels de retour.

| Date       | Événement                      | Courriel reçu après |
| ---------- | ------------------------------ | ------------------- |
| 23/12/2026 | Base coupée (l'API répond 503) | 101 s               |
| 23/12/2026 | Site coupé                     | 98 s                |
| 23/12/2026 | Sauvegarde en échec            | 17 s                |
| 23/12/2026 | Base rallumée                  | 53 s                |
| 23/12/2026 | Site rallumé                   | 54 s                |

Cinq courriels étaient attendus, et il n'y en a pas eu un de plus. Dans le pire des cas, une panne est annoncée en deux minutes environ : jusqu'à une minute avant la mesure suivante, puis les deux nouveaux essais.

Ce qui n'est pas encore prouvé : la plateforme n'est pas en ligne, donc l'alerte est arrivée dans une boîte de test et pas dans une vraie boîte de l'ORTM. Après la mise en production, il faut refaire l'essai une fois avec la vraie adresse (dans Uptime Kuma, le bouton « Test » du courriel d'alerte, puis une vraie coupure annoncée).
