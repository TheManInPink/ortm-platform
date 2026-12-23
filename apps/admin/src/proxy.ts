// Proxy Next.js 16 (ancien « middleware ») : il s'exécute avant chaque page du back-office.
// Il fait quatre choses :
// 1. il donne à chaque requête un identifiant de corrélation, que la page transmet à l'API ;
// 2. il pose le cookie anti-CSRF s'il manque ;
// 3. il renouvelle les jetons quand le jeton d'accès arrive à expiration (une page serveur ne
//    peut pas écrire de cookie, alors c'est ici que ça se passe) ;
// 4. il envoie vers la page de connexion quand il n'y a aucune session.
// Les route handlers du BFF (/bff/...) ne passent pas par ici : ils reçoivent des fichiers, que
// le proxy garderait en mémoire, et ils font eux-mêmes ces vérifications.

// Outils de Next.js pour lire la requête et continuer le traitement.
import { NextResponse, type NextRequest } from 'next/server';
// Renouvellement unique des jetons.
import { refreshTokens } from './lib/session/refresh';
// Noms des cookies et règles de la session.
import {
  ACCESS_COOKIE,
  clearSession,
  CSRF_COOKIE,
  isAccessFresh,
  isCsrfToken,
  newCsrfToken,
  REFRESH_COOKIE,
  writeCsrf,
  writeSession,
} from './lib/session/session';

// Pages ouvertes sans session.
const PUBLIC_PATHS = new Set(['/connexion']);

// Cookies d'une réponse.
type ResponseCookies = NextResponse['cookies'];

// Fonction appelée par Next.js.
export async function proxy(request: NextRequest) {
  // On crée toujours un nouvel identifiant. Celui qu'enverrait le navigateur est ignoré, pour
  // qu'on ne puisse pas glisser de fausses valeurs dans nos journaux.
  const requestId = crypto.randomUUID();
  // Chemin demandé, avec ses paramètres.
  const { pathname, search } = request.nextUrl;
  // Cookies à écrire sur la réponse, quelle qu'elle soit.
  const changes: ((cookies: ResponseCookies) => void)[] = [];

  // Jeton anti-CSRF : on en crée un s'il manque ou s'il a une forme inattendue.
  if (!isCsrfToken(request.cookies.get(CSRF_COOKIE)?.value)) {
    // Nouveau jeton.
    const token = newCsrfToken();
    // La page le lit dans cette même requête (le layout le donne aux formulaires)...
    request.cookies.set(CSRF_COOKIE, token);
    // ... et le navigateur le garde pour les suivantes.
    changes.push((cookies) => writeCsrf(cookies, token));
  }

  // Session : le jeton d'accès est-il encore bon ?
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  let mayContinue = isAccessFresh(request.cookies.get(ACCESS_COOKIE)?.value);
  // Jeton expiré (ou presque), mais session ouverte : on le renouvelle.
  if (!mayContinue && refresh) {
    // Un seul renouvellement par jeton, même avec plusieurs requêtes simultanées.
    const outcome = await refreshTokens(refresh, request.headers);
    if (outcome.kind === 'renouvele') {
      // La page utilise tout de suite les nouveaux jetons...
      request.cookies.set(ACCESS_COOKIE, outcome.tokens.accessToken);
      request.cookies.set(REFRESH_COOKIE, outcome.tokens.refreshToken);
      // ... et le navigateur les reçoit.
      changes.push((cookies) => writeSession(cookies, outcome.tokens));
      mayContinue = true;
    } else if (outcome.kind === 'invalide') {
      // Session fermée côté API : on efface les cookies devenus inutiles.
      request.cookies.delete(ACCESS_COOKIE);
      request.cookies.delete(REFRESH_COOKIE);
      changes.push(clearSession);
    } else {
      // API injoignable, ou renouvellement fait par un autre serveur : on laisse passer.
      // La page appellera l'API et réagira (message de panne, ou retour à la connexion).
      mayContinue = true;
    }
  }

  // Page protégée sans session : direction la connexion, en gardant la page demandée.
  if (!mayContinue && !PUBLIC_PATHS.has(pathname)) {
    // Adresse de la page de connexion, avec l'adresse de retour.
    const login = new URL('/connexion', request.url);
    login.search = '';
    login.searchParams.set('suite', `${pathname}${search}`);
    // Redirection temporaire.
    const response = NextResponse.redirect(login);
    return finish(response, requestId, changes);
  }

  // Copie des en-têtes reçus (cookies mis à jour compris), avec l'identifiant et le chemin.
  // Le chemin sert aux pages serveur pour revenir au bon endroit après une reconnexion.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('x-pathname', `${pathname}${search}`);
  // La page reçoit ces en-têtes à la place de ceux du navigateur.
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  return finish(response, requestId, changes);
}

// Termine une réponse : cookies à écrire, et identifiant donné au navigateur.
function finish(
  response: NextResponse,
  requestId: string,
  changes: ((cookies: ResponseCookies) => void)[],
) {
  // Chaque changement de cookie.
  for (const change of changes) change(response.cookies);
  // Le navigateur reçoit l'identifiant : utile pour signaler un problème précis.
  response.headers.set('x-request-id', requestId);
  // Le JavaScript de la page ne peut pas lire ses propres en-têtes, sauf « Server-Timing ». C'est
  // par là qu'une erreur du navigateur retrouve son identifiant (@ortm/observability/browser).
  response.headers.set('server-timing', `requestId;desc="${requestId}"`);
  return response;
}

// Adresses concernées : tout sauf les fichiers statiques, qui n'appellent jamais l'API, et le
// BFF (/bff/...), qui fait ses propres vérifications.
export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|robots.txt|bff/).*)'],
};
