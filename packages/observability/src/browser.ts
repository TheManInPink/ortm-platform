// Partie navigateur : attrape les erreurs JavaScript et les envoie au serveur Next.js du même
// site, qui les nettoie et les transmet. Aucun kit n'est chargé chez le visiteur (moins de 2 Ko),
// aucun cookie n'est envoyé, et rien n'est enregistré dans le navigateur.

// Forme du signalement.
import type { ClientReport } from './lib/client-report.js';

// Nombre maximal de signalements par page chargée : une erreur dans une boucle ne doit pas
// inonder le serveur.
const MAX_REPORTS = 5;
// Erreurs sans intérêt : bruit connu des navigateurs, et requêtes annulées en changeant de page.
const IGNORED = /ResizeObserver loop|^Script error\.?$|AbortError|Load failed|Failed to fetch/;
// Extensions installées par le visiteur : leurs erreurs ne viennent pas du site.
const EXTENSION = /(?:chrome|moz|safari-web)-extension:\/\//;

// Adresse de la route qui reçoit les signalements ; vide tant que le suivi n'est pas installé.
let endpoint = '';
// Erreurs déjà signalées sur cette page.
let seen = new Set<string>();

// Envoie un petit objet JSON au même site, même si la page est en train de se fermer.
export function sendJson(url: string, body: unknown): void {
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // La requête survit à la fermeture de la page.
      keepalive: true,
      // Ni cookie ni session : le serveur n'en a pas besoin.
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // Mesurer ou signaler ne doit jamais gêner le visiteur.
  }
}

// Identifiant de la requête qui a chargé cette page. proxy.ts l'écrit dans l'en-tête
// « Server-Timing », le seul que JavaScript peut lire pour la page elle-même.
export function pageRequestId(): string | undefined {
  // Mesure de la navigation en cours.
  const [navigation] = performance.getEntriesByType?.('navigation') ?? [];
  const timings = (navigation as PerformanceNavigationTiming | undefined)?.serverTiming ?? [];
  return timings.find((timing) => timing.name === 'requestId')?.description || undefined;
}

// Signale une erreur attrapée dans le navigateur.
export function reportClientError(error: unknown, source: string): void {
  // Suivi pas installé, ou assez de signalements pour cette page.
  if (!endpoint || seen.size >= MAX_REPORTS) return;
  // Une erreur avec un « digest » vient du serveur : il l'a déjà signalée lui-même. Next.js en
  // met un aussi sur ses redirections et ses pages introuvables, qui ne sont pas des erreurs.
  if (typeof error === 'object' && error !== null && 'digest' in error && error.digest) return;
  // Nom, message et pile, même si le code a lancé autre chose qu'une erreur.
  const known = error instanceof Error;
  const name = known ? error.name : 'Error';
  const message = known ? error.message : typeof error === 'string' ? error : 'Valeur inconnue';
  const stack = known ? error.stack : undefined;
  // Bruit et extensions.
  if (IGNORED.test(message) || IGNORED.test(name) || EXTENSION.test(stack ?? '')) return;
  // Déjà signalée.
  const key = `${name}:${message}`;
  if (seen.has(key)) return;
  seen.add(key);
  // Signalement, sans les paramètres de l'adresse.
  const report: ClientReport = {
    name,
    message,
    page: location.pathname,
    source,
    ...(stack ? { stack } : {}),
  };
  const requestId = pageRequestId();
  sendJson(endpoint, requestId ? { ...report, requestId } : report);
}

// Écoute les erreurs que personne n'attrape. À appeler dans instrumentation-client.ts, que
// Next.js exécute avant de rendre la page interactive.
export function installErrorReporting(url: string): void {
  // Déjà installé.
  if (endpoint) return;
  endpoint = url;
  // Erreur dans un script de la page.
  addEventListener('error', (event) =>
    reportClientError(event.error ?? event.message, 'navigateur'),
  );
  // Promesse refusée sans « catch ».
  addEventListener('unhandledrejection', (event) =>
    reportClientError((event as PromiseRejectionEvent).reason, 'navigateur'),
  );
}

// Remet le module à zéro (tests seulement).
export function resetErrorReporting(): void {
  endpoint = '';
  seen = new Set();
}
