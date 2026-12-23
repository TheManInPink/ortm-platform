# 0018. OpenTelemetry pour les traces et les mesures, Web Vitals compris

Statut : acceptée (décembre 2026).

## Contexte

On veut savoir pourquoi une page est lente : la requête SQL, un appel extérieur, ou le réseau du visiteur. Et on ne veut pas dépendre d'un fournisseur.

## Décision

L'API utilise OpenTelemetry, le standard libre que tous les outils acceptent (Grafana, Jaeger, Datadog...). Le SDK démarre dans `main.ts`, seulement si `OTEL_EXPORTER_OTLP_ENDPOINT` existe.

L'instrumentation automatique de HTTP et d'Express n'est pas utilisée. Avec des modules ES, elle demande un chargeur spécial au lancement de Node.js, et elle enregistre l'adresse complète et l'adresse IP du client. Un petit middleware fait la même chose avec seulement la route (`/articles/:slug`), la méthode, le statut et la durée. Prisma, les appels sortants et la boucle d'événements de Node.js utilisent leurs instrumentations officielles, qui marchent sans chargeur. Les valeurs des requêtes SQL ne sont pas dans les traces, seulement `$1`, `$2`.

Les Web Vitals du site suivent le même chemin. Le navigateur envoie ses mesures au site quand on quitte la page, le site les transmet à l'API, et l'API en fait des histogrammes. Seul le type de page est gardé (« article »), jamais son adresse. Il n'y a ni cookie, ni identifiant, ni service extérieur : pas besoin de bandeau de consentement pour ça.

## Conséquences

Un seul réglage envoie les données ailleurs. Les sondes de santé ne sont pas tracées, sinon elles rempliraient l'outil. Les fronts n'ont pas de traces à eux : leur appel à l'API porte le même `requestId`, ce qui suffit pour suivre une requête. La route des mesures est publique mais demande le secret partagé du site, pour que personne ne puisse fausser les chiffres.
