// Proxy Next.js 16 (ancien « middleware ») : il s'exécute avant chaque page.
// Il fait deux choses :
// 1. il donne à chaque requête un identifiant de corrélation, transmis à l'API, pour suivre
//    une visite d'un bout à l'autre dans les journaux ;
// 2. il redirige les adresses de l'ancien site (liens partagés, résultats de Google) vers
//    leurs nouvelles pages, avec un code 301, d'après la table gérée dans le back-office.

// Outils de Next.js pour lire la requête et y répondre.
import { NextResponse, type NextRequest } from 'next/server';
// Pages du nouveau site.
import { isSitePath } from '@ortm/domain';
// Adresse de l'API.
import { apiUrl } from './lib/api';
// Adresse du visiteur transmise à l'API (sa limite de débit compte par visiteur).
import { visitorHeaders } from './lib/visitor';

// Redirection trouvée : destination interne et code HTTP (301 définitive, 302 temporaire).
export interface RedirectTarget {
  toPath: string;
  statusCode: 301 | 302;
}

// Les pages du nouveau site n'ont pas de redirection : inutile de demander à l'API. La liste
// de leurs débuts d'adresses est dans @ortm/domain, parce que l'API s'en sert aussi pour
// refuser une redirection qui ne servirait jamais.
export { isSitePath };

// Mémoire des réponses de l'API, pour ne pas l'appeler à chaque visite : 5 minutes, comme
// l'en-tête « cache-control » qu'elle renvoie. Les absences (null) sont gardées aussi.
const CACHE_TTL_MS = 5 * 60_000;
// Taille maximale : un robot qui essaie des milliers d'adresses ne remplit pas la mémoire.
const CACHE_MAX = 1000;
// Clé : chemin et paramètres ; valeur : redirection (ou null) et date d'expiration.
const cache = new Map<string, { target: RedirectTarget | null; expires: number }>();

// Vide la mémoire (utilisé par les tests).
export function clearRedirectCache(): void {
  cache.clear();
}

// Délai maximal d'attente de l'API : une API lente ne doit pas bloquer tout le site.
const LOOKUP_TIMEOUT_MS = 1500;

// Demande à l'API si l'ancienne adresse a une nouvelle destination.
export async function lookupRedirect(
  path: string,
  headers: Headers,
): Promise<RedirectTarget | null> {
  // Réponse déjà connue et encore fraîche.
  const known = cache.get(path);
  if (known && known.expires > Date.now()) return known.target;
  // Appel à l'API.
  let target: RedirectTarget | null = null;
  try {
    const url = `${apiUrl()}/api/v1/redirects/resolve?path=${encodeURIComponent(path)}`;
    const response = await fetch(url, {
      headers: visitorHeaders(headers),
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    // 404 : pas de redirection (on le mémorise). Autre erreur : on ne mémorise rien.
    if (response.status === 404) target = null;
    else if (!response.ok) return null;
    else {
      // Réponse de l'API, vérifiée avant usage.
      const body = (await response.json()) as Partial<RedirectTarget>;
      // Destination interne uniquement (« /... » mais pas « //autre-site »).
      if (typeof body.toPath === 'string' && /^\/(?!\/)/.test(body.toPath))
        target = { toPath: body.toPath, statusCode: body.statusCode === 302 ? 302 : 301 };
    }
  } catch {
    // API injoignable ou trop lente : la page demandée s'affiche normalement (souvent une 404).
    return null;
  }
  // Mémorisation, en retirant la plus ancienne entrée si la mémoire est pleine.
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(path, { target, expires: Date.now() + CACHE_TTL_MS });
  return target;
}

// Fonction appelée par Next.js.
export async function proxy(request: NextRequest) {
  // On crée toujours un nouvel identifiant. Celui qu'enverrait le visiteur est ignoré, pour
  // qu'on ne puisse pas glisser de fausses valeurs dans nos journaux.
  const requestId = crypto.randomUUID();
  // Copie des en-têtes reçus, avec l'identifiant en plus.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  // Ancienne adresse ? On ne cherche que pour les GET et HEAD hors des pages du nouveau site.
  const { pathname, search } = request.nextUrl;
  if ((request.method === 'GET' || request.method === 'HEAD') && !isSitePath(pathname)) {
    // L'ancien site utilisait parfois des paramètres (« ?id=12 ») : ils font partie de la clé.
    const path = `${pathname}${search}`;
    const target = path.length <= 300 ? await lookupRedirect(path, requestHeaders) : null;
    if (target) {
      // Redirection vers la nouvelle page du même site.
      const response = NextResponse.redirect(
        new URL(target.toPath, request.nextUrl),
        target.statusCode,
      );
      response.headers.set('x-request-id', requestId);
      return response;
    }
  }
  // La page reçoit l'identifiant dans les en-têtes de la requête.
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Le visiteur le reçoit aussi : utile pour signaler un problème précis.
  response.headers.set('x-request-id', requestId);
  // Le JavaScript de la page ne peut pas lire ses propres en-têtes, sauf « Server-Timing ». C'est
  // par là qu'une erreur du navigateur retrouve son identifiant (@ortm/observability/browser),
  // même quand la page vient du cache.
  response.headers.set('server-timing', `requestId;desc="${requestId}"`);
  return response;
}

// Adresses concernées : tout sauf les fichiers statiques, qui n'appellent jamais l'API.
export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|robots.txt|sitemap.xml).*)'],
};
