// Fabrique l'événement envoyé à GlitchTip ou à Sentry. Au lieu de retirer ce qui est interdit
// (on en oublierait), on reconstruit un événement neuf avec les seuls champs permis : c'est une
// liste blanche. Ni en-tête, ni cookie, ni corps, ni adresse IP, ni compte ne peuvent passer.

// Types de l'événement et des lignes de la pile.
import type { ErrorEvent, StackFrame } from '@sentry/core';
// Nettoyage des textes.
import { scrubFilename, scrubPath, scrubText } from './scrub.js';

// Forme d'un identifiant de corrélation (la même règle que dans l'API).
export const REQUEST_ID = /^[\w-]{8,64}$/;
// Valeur courte sans espace : code d'erreur, méthode, nom de tâche.
const WORD = /^[\w.:-]{1,80}$/;

// Garde une valeur seulement si elle a la forme attendue.
const matching = (pattern: RegExp) => (value: unknown) =>
  pattern.test(String(value)) ? String(value) : undefined;

// Étiquettes permises, avec le contrôle de chacune. Une étiquette absente d'ici est ignorée.
const TAGS = {
  // Projet qui signale l'erreur : api, web ou admin.
  service: matching(WORD),
  // Identifiant de la requête : c'est lui qui relie l'erreur aux journaux des trois projets.
  requestId: matching(REQUEST_ID),
  // Identifiant de la requête envoyée à l'API, quand l'erreur d'un front vient d'elle.
  apiRequestId: matching(REQUEST_ID),
  // Identifiant de la trace OpenTelemetry.
  traceId: matching(/^[0-9a-f]{32}$/),
  // D'où vient l'erreur : http, graphql, tache, file, rendu, navigateur...
  source: matching(WORD),
  // Méthode HTTP.
  method: matching(WORD),
  // Route ou page, sans paramètres.
  route: scrubPath,
  // Code stable de l'erreur (ERREUR_INTERNE, P2010, ECONNREFUSED...).
  code: matching(WORD),
  // Code de la cause (« fetch failed » cache souvent un ECONNREFUSED).
  cause: matching(WORD),
  // Statut HTTP renvoyé.
  status: matching(/^\d{3}$/),
  // Résumé donné par Next.js, affiché au visiteur comme référence de l'incident.
  digest: matching(WORD),
  // Nom de la tâche planifiée ou de la file.
  job: matching(WORD),
} satisfies Record<string, (value: unknown) => string | undefined>;

// Étiquettes qu'on peut joindre à une erreur.
export type ErrorTags = Partial<Record<keyof typeof TAGS, string | number | null | undefined>>;

// Garde les étiquettes permises et valables.
export function cleanTags(tags: Record<string, unknown>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [name, check] of Object.entries(TAGS)) {
    // Absente : rien à faire.
    const value = tags[name];
    if (value === undefined || value === null || value === '') continue;
    // Contrôlée ou nettoyée.
    const kept = check(value);
    if (kept) clean[name] = kept;
  }
  return clean;
}

// Ligne de la pile : fichier raccourci, fonction et position. Pas de variables locales ni
// d'extrait de code.
function cleanFrame(frame: StackFrame): StackFrame {
  return {
    filename: scrubFilename(frame.filename),
    function: scrubText(frame.function ?? '?'),
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
  };
}

// Reconstruit l'événement avec les seuls champs permis.
export function cleanEvent(event: ErrorEvent): ErrorEvent {
  return {
    // Une erreur n'a pas de type d'événement (les transactions en ont un).
    type: undefined,
    // Champs techniques sans donnée personnelle.
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    environment: event.environment,
    release: event.release,
    // Étiquettes contrôlées une par une.
    tags: cleanTags(event.tags ?? {}),
    // Erreur : nom, message nettoyé et pile raccourcie.
    exception: {
      values: (event.exception?.values ?? []).map((item) => ({
        type: scrubText(item.type ?? 'Error'),
        value: scrubText(item.value),
        mechanism: { type: 'generic', handled: item.mechanism?.handled ?? true },
        ...(item.stacktrace
          ? { stacktrace: { frames: (item.stacktrace.frames ?? []).map(cleanFrame) } }
          : {}),
      })),
    },
  };
}
