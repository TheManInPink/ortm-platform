// Envoi des erreurs à GlitchTip (libre) ou à Sentry : les deux parlent le même protocole.
// On utilise le petit client de @sentry/core plutôt que @sentry/node ou @sentry/nextjs. Ces deux
// kits observent toute l'application et ramassent d'eux-mêmes les en-têtes, les cookies et
// les requêtes SQL. Ici, rien n'est ramassé : seule une erreur passée à capture() part, et
// seulement avec les champs permis par event.ts (voir l'ADR 0017).

// Requêtes HTTP de Node.js. On n'utilise pas fetch : Next.js remplace celui du serveur pour gérer
// son cache, et OpenTelemetry le trace.
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
// Client, lecture de la pile et envoi du SDK Sentry.
import {
  createStackParser,
  createTransport,
  Scope,
  type BaseTransportOptions,
  type TransportMakeRequestResponse,
} from '@sentry/core';
import { nodeStackLineParser, ServerRuntimeClient } from '@sentry/core/server';
// Signalement du navigateur.
import { parseClientReport } from './lib/client-report.js';
// Événement réduit à la liste blanche.
import { cleanEvent, cleanTags, type ErrorTags } from './lib/event.js';
// Limite de débit.
import { perMinute } from './lib/rate.js';

// Outils utiles aux applications.
export type { ErrorTags } from './lib/event.js';
export { perMinute } from './lib/rate.js';

// Réglages d'un rapporteur.
export interface ErrorReporterOptions {
  // Adresse du projet GlitchTip ou Sentry. Absente : rien n'est envoyé.
  dsn?: string | undefined;
  // Projet qui signale : api, web ou admin.
  service: string;
  // Déploiement : development, staging, production...
  environment?: string | undefined;
  // Version déployée (empreinte du commit).
  release?: string | undefined;
  // Nombre maximal d'erreurs envoyées par minute.
  maxPerMinute?: number;
}

// Ce que les applications utilisent.
export interface ErrorReporter {
  // Faux sans DSN : capture() ne fait alors rien.
  readonly enabled: boolean;
  // Signale une erreur ; renvoie son identifiant, ou null si rien n'est parti.
  capture(error: unknown, tags?: ErrorTags): string | null;
  // Attend la fin des envois en cours (avant d'arrêter le programme).
  flush(timeoutMs?: number): Promise<boolean>;
}

// Attente maximale d'une réponse de GlitchTip.
const SEND_TIMEOUT_MS = 5000;

// Envoie une enveloppe au serveur de suivi des erreurs.
function post(
  options: BaseTransportOptions,
  body: string | Uint8Array,
): Promise<TransportMakeRequestResponse> {
  return new Promise((resolve, reject) => {
    // HTTP en local, HTTPS en ligne.
    const send = options.url.startsWith('https:') ? httpsRequest : httpRequest;
    const request = send(
      options.url,
      {
        method: 'POST',
        headers: { ...options.headers, 'content-type': 'application/x-sentry-envelope' },
        timeout: SEND_TIMEOUT_MS,
      },
      (response) => {
        // Le corps de la réponse ne sert à rien, mais il faut le lire pour libérer la connexion.
        response.resume();
        // Un en-tête répété arrive sous forme de liste.
        const header = (name: string) => {
          const value = response.headers[name];
          return (Array.isArray(value) ? value[0] : value) ?? null;
        };
        // Ces deux en-têtes disent au client de ralentir quand le serveur est saturé.
        response.on('end', () =>
          resolve({
            statusCode: response.statusCode ?? 0,
            headers: {
              'x-sentry-rate-limits': header('x-sentry-rate-limits'),
              'retry-after': header('retry-after'),
            },
          }),
        );
      },
    );
    // Serveur trop lent ou injoignable.
    request.on('timeout', () => request.destroy(new Error('Délai dépassé')));
    request.on('error', reject);
    request.end(body);
  });
}

// Une propriété texte d'une erreur, par exemple « code » ou « digest ».
function property(error: unknown, name: string): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const value = (error as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : undefined;
}

// Étiquettes lues sur l'erreur elle-même.
function tagsOf(error: unknown): ErrorTags {
  // Cause directe (fetch range la vraie raison d'une panne réseau dans « cause »).
  const cause =
    typeof error === 'object' && error !== null && 'cause' in error ? error.cause : null;
  return {
    code: property(error, 'code'),
    digest: property(error, 'digest'),
    cause: property(cause, 'code') ?? property(cause, 'name'),
    // Les erreurs du client de l'API portent l'identifiant de la requête reçue par l'API.
    apiRequestId: property(error, 'requestId'),
  };
}

// Crée un rapporteur. Une adresse illisible le désactive : le suivi des erreurs ne doit jamais
// empêcher une application de démarrer.
export function createErrorReporter(options: ErrorReporterOptions): ErrorReporter {
  const disabled: ErrorReporter = {
    enabled: false,
    capture: () => null,
    flush: async () => true,
  };
  // Pas d'adresse : suivi éteint (poste local, tests).
  if (!options.dsn) return disabled;
  // Client sans aucune intégration : il n'observe rien tout seul.
  const client = new ServerRuntimeClient({
    dsn: options.dsn,
    platform: 'node',
    environment: options.environment,
    release: options.release,
    integrations: [],
    sendClientReports: false,
    stackParser: createStackParser(nodeStackLineParser()),
    transport: (transport) => createTransport(transport, ({ body }) => post(transport, body)),
    // Dernière étape avant l'envoi : l'événement est reconstruit avec les champs permis.
    beforeSend: cleanEvent,
  });
  // Adresse illisible : le SDK l'a déjà écrit dans la console.
  if (!client.getDsn()) return disabled;
  client.init();
  // Limite de débit propre à ce rapporteur.
  const allowed = perMinute(options.maxPerMinute ?? 60);
  return {
    enabled: true,
    capture(error, tags = {}) {
      try {
        // Trop d'erreurs cette minute.
        if (!allowed()) return null;
        // Étiquettes de l'erreur, puis celles de l'appelant (qui gagnent), puis le projet.
        const given = Object.entries(tags).filter(([, value]) => value !== undefined);
        const scope = new Scope();
        scope.setTags(
          cleanTags({ ...tagsOf(error), ...Object.fromEntries(given), service: options.service }),
        );
        return client.captureException(error, {}, scope);
      } catch {
        // Signaler une erreur ne doit jamais en créer une autre.
        return null;
      }
    },
    flush: async (timeoutMs = 2000) => client.flush(timeoutMs),
  };
}

// Rapporteur d'un serveur Next.js, réglé par ses variables d'environnement. Il est créé à la
// première erreur, puis réutilisé.
const reporters = new Map<string, ErrorReporter>();
export function reporterFromEnv(service: string): ErrorReporter {
  // Déjà créé.
  const known = reporters.get(service);
  if (known) return known;
  const env = process.env;
  const reporter = createErrorReporter({
    service,
    dsn: env['SENTRY_DSN'],
    // Vercel donne son propre nom d'environnement et l'empreinte du commit déployé.
    environment: env['APP_ENV'] || env['VERCEL_ENV'] || env['NODE_ENV'],
    release: env['RELEASE'] || env['VERCEL_GIT_COMMIT_SHA'],
  });
  reporters.set(service, reporter);
  return reporter;
}

// Ce que Next.js donne à onRequestError (instrumentation.ts) et qui nous sert.
interface NextRequestInfo {
  method: string;
  headers: Record<string, string | string[] | undefined>;
}
interface NextErrorContext {
  // Modèle de la route, par exemple « /articles/[slug] » : jamais l'adresse complète.
  routePath: string;
  // render, route, action ou proxy.
  routeType: string;
}

// Signale une erreur du serveur Next.js, avec l'identifiant posé par proxy.ts.
export async function reportRequestError(
  reporter: ErrorReporter,
  error: unknown,
  request: NextRequestInfo,
  context: NextErrorContext,
): Promise<void> {
  // Identifiant de la requête du visiteur (absent quand Next.js reconstruit une page seul).
  const header = request.headers['x-request-id'];
  reporter.capture(error, {
    requestId: Array.isArray(header) ? header[0] : header,
    method: request.method,
    route: context.routePath,
    source: context.routeType,
  });
  // Sur un hébergement sans serveur, le programme peut être gelé juste après la réponse.
  await reporter.flush();
}

// Taille maximale d'un signalement du navigateur.
const MAX_BODY = 16_384;

// La requête vient-elle d'une page du même site ? Le navigateur écrit lui-même ces en-têtes.
function sameSite(request: Request): boolean {
  // Navigateurs récents.
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  // Sinon, on compare l'origine et le domaine demandé.
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  return Boolean(origin && host && URL.canParse(origin) && new URL(origin).host === host);
}

// Firefox et Safari écrivent « fonction@adresse:1:2 ». On le réécrit comme Chrome et Node.js,
// « at fonction (adresse:1:2) », que l'analyseur de pile comprend.
function v8Stack(report: { name: string; message: string; stack?: string }): string {
  const lines = (report.stack ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*([^@\s]*)@(.+:\d+:\d+)\s*$/, '    at $1 ($2)'))
    .map((line) => line.replace(/^ {4}at {2}\(/, '    at <anonymous> ('))
    .filter((line) => /^\s*at /.test(line));
  return [`${report.name}: ${report.message}`, ...lines].join('\n');
}

// Réponse vide, jamais gardée en cache.
export function emptyAnswer(status: number): Response {
  return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
}

// Lit un petit envoi JSON fait par une page du site (erreur, mesure de vitesse). La route est
// publique : on contrôle l'origine, le débit et la taille avant de lire quoi que ce soit.
// Renvoie le contenu, ou la réponse de refus.
export async function readPageJson(
  request: Request,
  allowed: () => boolean,
): Promise<{ body: unknown } | { refusal: Response }> {
  // Un autre site ne peut pas nous envoyer de données depuis ses pages.
  if (!sameSite(request)) return { refusal: emptyAnswer(403) };
  // Trop gros, d'après la taille annoncée.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY)
    return { refusal: emptyAnswer(413) };
  // Trop d'envois cette minute.
  if (!allowed()) return { refusal: emptyAnswer(429) };
  // Corps lu puis mesuré : la taille annoncée peut manquer.
  const text = await request.text().catch(() => '');
  if (text.length > MAX_BODY) return { refusal: emptyAnswer(413) };
  try {
    return { body: JSON.parse(text) as unknown };
  } catch {
    // Corps illisible.
    return { refusal: emptyAnswer(400) };
  }
}

// Fabrique la route qui reçoit les erreurs des navigateurs (même code pour les deux fronts).
export function clientReportHandler(getReporter: () => ErrorReporter, maxPerMinute = 30) {
  // Limite propre à la route : un visiteur malveillant ne peut pas cacher les erreurs du serveur.
  const allowed = perMinute(maxPerMinute);
  return async (request: Request): Promise<Response> => {
    // Contrôles et lecture.
    const received = await readPageJson(request, allowed);
    if ('refusal' in received) return received.refusal;
    // Forme attendue.
    const report = parseClientReport(received.body);
    if (!report) return emptyAnswer(400);
    // On refait une erreur ordinaire, avec la pile du navigateur.
    const error = new Error(report.message);
    error.name = report.name;
    error.stack = v8Stack(report);
    const reporter = getReporter();
    // Un identifiant de requête mal formé est écarté avec les autres étiquettes (event.ts).
    reporter.capture(error, {
      requestId: report.requestId,
      route: report.page,
      source: report.source,
    });
    await reporter.flush();
    // Reçu. On ne dit pas si le suivi est actif.
    return emptyAnswer(204);
  };
}
