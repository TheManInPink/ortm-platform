// Trace et durée de chaque requête HTTP. L'intergiciel passe juste après celui du contexte : il
// connaît donc l'identifiant de la requête. Il ne note que la méthode, le modèle de la route et
// le statut : jamais l'adresse complète, l'adresse IP, le navigateur ou les en-têtes.

// Interface d'OpenTelemetry : sans kit démarré, tous ces appels ne font rien.
import { context, metrics, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';
// Coupe les traces dans une partie du programme.
import { suppressTracing } from '@opentelemetry/core';
// Types Express.
import type { NextFunction, Request, Response } from 'express';
// Contexte de requête.
import { currentContext } from '../common/request-context.js';
// Nom commun.
import { TELEMETRY_NAME } from './telemetry.js';

// Méthodes connues. Une méthode inventée par un robot ne doit pas créer une nouvelle série.
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
// Bornes de l'histogramme des durées, en secondes (celles que conseille OpenTelemetry).
const DURATION_BUCKETS = [
  0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10,
];

// Modèle de la route, par exemple « /api/v1/articles/:slug ».
export function routeOf(request: Request): string {
  // Express range la route choisie sur la requête, une fois trouvée.
  const path: unknown = (request.route as { path?: unknown } | undefined)?.path;
  if (typeof path === 'string') return path;
  // GraphQL est branché sans route Express. Tout le reste n'existe pas (404).
  return request.path === '/graphql' ? '/graphql' : 'inconnue';
}

// Fabrique l'intergiciel (après le démarrage d'OpenTelemetry).
export function telemetryMiddleware() {
  // Outils de trace et de mesure.
  const tracer = trace.getTracer(TELEMETRY_NAME);
  const duration = metrics
    .getMeter(TELEMETRY_NAME)
    .createHistogram('http.server.request.duration', {
      description: 'Durée des requêtes HTTP reçues',
      unit: 's',
      advice: { explicitBucketBoundaries: DURATION_BUCKETS },
    });
  // Intergiciel Express.
  return (request: Request, response: Response, next: NextFunction): void => {
    // Les sondes de santé passent toutes les minutes : ni trace ni mesure, base comprise.
    if (request.path.includes('/health/')) {
      context.with(suppressTracing(context.active()), next);
      return;
    }
    // Début.
    const start = performance.now();
    const method = METHODS.has(request.method) ? request.method : '_OTHER';
    // Une trace neuve par requête, reliée aux journaux par l'identifiant de la requête.
    const span = tracer.startSpan(method, {
      kind: SpanKind.SERVER,
      root: true,
      attributes: {
        'http.request.method': method,
        'ortm.request_id': currentContext()?.requestId ?? 'inconnu',
      },
    });
    // Le journal HTTP reprend l'identifiant de la trace (voir app.module.ts).
    if (span.isRecording())
      (request as Request & { traceId?: string }).traceId = span.spanContext().traceId;
    // Fin de la réponse, ou connexion coupée par le client.
    response.once('close', () => {
      const attributes = {
        'http.request.method': method,
        'http.route': routeOf(request),
        'http.response.status_code': response.statusCode,
      };
      // Le nom complet n'est connu qu'ici, une fois la route trouvée.
      span.updateName(`${method} ${attributes['http.route']}`);
      span.setAttributes(attributes);
      // Seules les erreurs du serveur sont des échecs.
      if (response.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
      duration.record((performance.now() - start) / 1000, attributes);
    });
    // La suite du traitement est rangée sous cette trace.
    context.with(trace.setSpan(context.active(), span), next);
  };
}
