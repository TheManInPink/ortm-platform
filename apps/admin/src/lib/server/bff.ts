// Outils des route handlers du BFF (Backend For Frontend, dossier src/app/bff).
// Le navigateur appelle le BFF, qui appelle l'API avec les jetons gardés dans les cookies.
// Chaque requête qui modifie quelque chose passe deux contrôles anti-CSRF :
// 1. l'origine : la requête doit venir d'une page du back-office lui-même ;
// 2. le jeton : l'en-tête x-csrf-token doit valoir le cookie anti-CSRF. Un autre site ne peut
//    ni lire ce cookie (HttpOnly), ni lire nos pages, ni ajouter cet en-tête à un formulaire.

// Interdit d'importer ce fichier dans un composant client.
import 'server-only';
// Requête et réponse de Next.js.
import { NextResponse, type NextRequest } from 'next/server';
// Renouvellement unique des jetons.
import { refreshTokens } from '../session/refresh';
// Règles de la session.
import {
  ACCESS_COOKIE,
  clearSession,
  CSRF_COOKIE,
  CSRF_HEADER,
  isAccessFresh,
  isCsrfToken,
  REFRESH_COOKIE,
  sameToken,
  writeSession,
} from '../session/session';
// Appel à l'API.
import { fetchApi, upstreamHeaders } from '../session/upstream';
// Jetons.
import type { TokenPair } from '../types';

// Réponse d'erreur au même format que l'API (problem+json).
export function problemResponse(status: number, code: string, detail: string): NextResponse {
  // Corps et en-têtes.
  return NextResponse.json(
    { type: 'about:blank', status, code, detail, errors: [] },
    {
      status,
      headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' },
    },
  );
}

// Origine attendue : celle du back-office, fixée par ADMIN_ORIGIN en ligne, ou déduite de
// l'en-tête Host en local (le même calcul que Next.js pour ses Server Actions).
function expectedHost(request: NextRequest): string | null {
  // Adresse publique déclarée.
  const configured = process.env['ADMIN_ORIGIN'];
  if (configured) return new URL(configured).host;
  // Sinon, l'hôte demandé par le navigateur (ou par le proxy devant Next.js).
  return request.headers.get('x-forwarded-host') ?? request.headers.get('host');
}

// La requête vient-elle d'une page du back-office ?
export function isSameOrigin(request: NextRequest): boolean {
  // Les navigateurs récents disent d'où vient la requête : seul « same-origin » est accepté.
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  // Un navigateur envoie toujours Origin sur un POST, PATCH ou DELETE : son absence est suspecte.
  const origin = request.headers.get('origin');
  if (!origin || origin === 'null') return false;
  // L'hôte de l'origine doit être le nôtre.
  try {
    return new URL(origin).host === expectedHost(request);
  } catch {
    // Origine illisible.
    return false;
  }
}

// Le jeton anti-CSRF envoyé est-il celui du cookie ?
export function hasValidCsrf(request: NextRequest): boolean {
  // Jeton du cookie et jeton de l'en-tête.
  const expected = request.cookies.get(CSRF_COOKIE)?.value;
  const sent = request.headers.get(CSRF_HEADER);
  // Les deux doivent exister, avoir la bonne forme et être identiques.
  return isCsrfToken(expected) && isCsrfToken(sent) && sameToken(sent, expected);
}

// Contrôle anti-CSRF complet. Renvoie une réponse 403 si la requête est refusée.
export function rejectForgery(request: NextRequest): NextResponse | null {
  // Origine d'abord.
  if (!isSameOrigin(request))
    return problemResponse(403, 'ORIGINE_REFUSEE', 'Requête refusée : origine inattendue.');
  // Puis le jeton.
  if (!hasValidCsrf(request))
    return problemResponse(
      403,
      'JETON_CSRF',
      'Requête refusée : rechargez la page puis recommencez.',
    );
  // Tout va bien.
  return null;
}

// Résultat d'un appel à l'API au nom de la session du navigateur.
export interface SessionCall {
  // Réponse de l'API, ou null si aucune session n'est utilisable.
  response: Response | null;
  // Nouveaux jetons à écrire dans les cookies.
  renewed?: TokenPair;
  // Vrai si la session est fermée : les cookies doivent être effacés.
  ended: boolean;
}

// Appelle l'API avec le jeton de la session. Si le jeton d'accès est expiré, ou si l'API le
// refuse, on renouvelle une fois les jetons et on recommence. Le corps est donc lu en entier
// avant l'envoi, pour pouvoir le renvoyer une seconde fois.
export async function callWithSession(
  request: NextRequest,
  path: string,
  init: { method: string; body?: ArrayBuffer; headers?: Headers },
): Promise<SessionCall> {
  // Jetons lus dans les cookies.
  let access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let renewed: TokenPair | undefined;
  // Renouvelle les jetons ; vrai si on a de nouveaux jetons.
  const renew = async (): Promise<'ok' | 'fin' | 'echec'> => {
    // Sans jeton de renouvellement, rien à faire.
    if (!refresh) return 'fin';
    // Un seul renouvellement par jeton, même avec des requêtes simultanées.
    const outcome = await refreshTokens(refresh, request.headers);
    if (outcome.kind === 'renouvele') {
      renewed = outcome.tokens;
      access = outcome.tokens.accessToken;
      return 'ok';
    }
    // Session fermée côté API.
    return outcome.kind === 'invalide' ? 'fin' : 'echec';
  };
  // Jeton expiré ou absent : on le renouvelle avant d'appeler.
  if (!isAccessFresh(access) && (await renew()) === 'fin') return { response: null, ended: true };
  // Toujours aucun jeton (API de renouvellement en panne) : on ne peut rien faire.
  if (!access) return { response: null, ended: false };
  // Envoi à l'API.
  const send = (token: string) => {
    // En-têtes du visiteur, puis ceux propres à cet appel (type de contenu, idempotence).
    const headers = upstreamHeaders(request.headers, token);
    init.headers?.forEach((value, key) => headers.set(key, value));
    return fetchApi(path, { method: init.method, headers, body: init.body });
  };
  let response = await send(access);
  // Jeton refusé alors qu'on ne l'a pas encore renouvelé : un essai de plus.
  if ((await sessionRefused(response)) && !renewed && (await renew()) === 'ok' && access)
    response = await send(access);
  // Session finie si l'API refuse toujours.
  return { response, renewed, ended: await sessionRefused(response) };
}

// Codes 401 qui ne parlent pas de la session : un mot de passe ou un code faux redemandé
// pour une action sensible (transfert du Super-Admin, désactivation de la double
// authentification). La session reste valable : il ne faut ni renouveler ni déconnecter.
const NOT_SESSION_CODES = new Set(['REAUTHENTIFICATION']);

// Vrai si l'API refuse la session elle-même (jeton expiré, session fermée).
async function sessionRefused(response: Response): Promise<boolean> {
  // Seul un 401 peut vouloir dire cela.
  if (response.status !== 401) return false;
  // Code de l'erreur, lu sur une copie pour laisser le corps intact.
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown } | null;
  return !(typeof body?.code === 'string' && NOT_SESSION_CODES.has(body.code));
}

// Recopie les changements de session sur la réponse envoyée au navigateur.
export function applySession(response: NextResponse, call: SessionCall): NextResponse {
  // Session finie : on efface les cookies.
  if (call.ended) clearSession(response.cookies);
  // Nouveaux jetons : on les écrit.
  else if (call.renewed) writeSession(response.cookies, call.renewed);
  // Réponse prête.
  return response;
}
