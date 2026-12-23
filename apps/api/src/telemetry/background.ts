// Contexte d'un travail sans requête HTTP (tâche planifiée, tâche de la file). Il reçoit son
// propre identifiant, comme une requête : ses journaux, ses erreurs, ses traces et ses entrées
// d'audit se retrouvent donc de la même façon.

// Identifiants aléatoires.
import { randomUUID } from 'node:crypto';
// Interface d'OpenTelemetry.
import { SpanStatusCode, trace } from '@opentelemetry/api';
// Contexte.
import { runInContext } from '../common/request-context.js';
// Nom commun.
import { TELEMETRY_NAME } from './telemetry.js';

// Exécute un travail dans son contexte et sa trace. L'erreur éventuelle est relancée.
export function runBackground<T>(
  source: 'tache' | 'file',
  name: string,
  work: () => Promise<T>,
): Promise<T> {
  // Identifiant neuf ; ni adresse ni navigateur.
  const requestId = randomUUID();
  return runInContext({ requestId, ip: null, userAgent: null }, () =>
    trace
      .getTracer(TELEMETRY_NAME)
      .startActiveSpan(
        `${source} ${name}`,
        { root: true, attributes: { 'ortm.request_id': requestId, 'ortm.job': name } },
        async (span) => {
          try {
            return await work();
          } catch (error) {
            // La trace montre l'échec, sans le message (il est dans les journaux).
            span.setStatus({ code: SpanStatusCode.ERROR });
            throw error;
          } finally {
            span.end();
          }
        },
      ),
  );
}
