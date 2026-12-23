// Traces et métriques avec OpenTelemetry, envoyées à un collecteur (OTLP sur HTTP). Tout est
// éteint sans OTEL_EXPORTER_OTLP_ENDPOINT, et le kit n'est alors même pas chargé en mémoire.
//
// On n'utilise pas les instrumentations automatiques de HTTP, d'Express et de NestJS : elles
// remplacent des modules au chargement (il faudrait lancer Node.js avec « --import »), et elles
// notent l'adresse IP, le navigateur et l'adresse complète demandée. Notre propre intergiciel
// (http.ts) fait la même chose en quelques lignes, sans donnée personnelle (voir l'ADR 0018).

// Outils NestJS.
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
// Type du kit (l'import de type ne charge rien).
import type { NodeSDK, NodeSDKConfiguration } from '@opentelemetry/sdk-node';
// Nettoyage des chemins.
import { scrubPath } from '@ortm/observability';
// Configuration.
import type { Env } from '../config/env.js';

// Nom donné à nos traces et à nos métriques.
export const TELEMETRY_NAME = 'ortm-api';

// Kit démarré, s'il l'est.
let sdk: NodeSDK | null = null;

// Démarre OpenTelemetry. À appeler avant de créer l'application : les métriques créées avant ce
// moment ne seraient jamais envoyées. « overrides » sert aux tests, qui gardent tout en mémoire.
export async function startTelemetry(
  env: Pick<Env, 'OTEL_EXPORTER_OTLP_ENDPOINT' | 'APP_ENV' | 'RELEASE'>,
  overrides: Partial<NodeSDKConfiguration> = {},
): Promise<boolean> {
  // Pas de collecteur, ou déjà démarré.
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT || sdk) return false;
  // Chargement seulement quand on en a besoin.
  const [{ NodeSDK }, { resourceFromAttributes }, { RuntimeNodeInstrumentation }, undici, prisma] =
    await Promise.all([
      import('@opentelemetry/sdk-node'),
      import('@opentelemetry/resources'),
      import('@opentelemetry/instrumentation-runtime-node'),
      import('@opentelemetry/instrumentation-undici'),
      import('@prisma/instrumentation'),
    ]);
  // L'adresse, les en-têtes d'accès, l'échantillonnage et l'intervalle d'envoi viennent des
  // variables standard OTEL_*, que le kit lit lui-même.
  sdk = new NodeSDK({
    // Ce qui identifie ce programme. La détection automatique est coupée : elle ajouterait le nom
    // de la machine, celui de la session et la ligne de commande.
    autoDetectResources: false,
    resource: resourceFromAttributes({
      'service.name': TELEMETRY_NAME,
      'service.version': env.RELEASE ?? 'inconnue',
      'deployment.environment.name': env.APP_ENV,
    }),
    instrumentations: [
      // Mémoire, boucle d'événements et ramasse-miettes de Node.js.
      new RuntimeNodeInstrumentation(),
      // Requêtes SQL de Prisma, avec leurs paramètres remplacés par $1, $2...
      new prisma.PrismaInstrumentation(),
      // Appels sortants faits avec fetch (YouTube, rafraîchissement du site).
      new undici.UndiciInstrumentation({
        // Seulement à l'intérieur d'une trace.
        requireParentforSpans: true,
        // Adresse sans ses paramètres (ils peuvent contenir une clé ou un courriel).
        startSpanHook: (request) => ({
          'url.full': `${request.origin}${scrubPath(request.path)}`,
          'url.path': scrubPath(request.path),
          'url.query': '',
        }),
      }),
    ],
    ...overrides,
  });
  sdk.start();
  return true;
}

// Envoie ce qui reste et arrête OpenTelemetry.
export async function stopTelemetry(): Promise<void> {
  // On oublie le kit tout de suite : un second appel ne fait rien.
  const running = sdk;
  sdk = null;
  // Un collecteur en panne ne doit pas empêcher l'API de s'arrêter.
  await running?.shutdown().catch(() => undefined);
}

// Arrête OpenTelemetry quand NestJS a fermé tous ses modules : les dernières traces partent.
@Injectable()
export class TelemetryLifecycle implements OnApplicationShutdown {
  // Dernière étape de l'arrêt.
  async onApplicationShutdown(): Promise<void> {
    await stopTelemetry();
  }
}
