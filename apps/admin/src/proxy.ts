// Proxy Next.js 16 (ancien « middleware ») : il s'exécute avant chaque page du back-office.
// Pour l'instant, il donne à chaque requête un identifiant de corrélation. La page le transmet
// à l'API, qui l'écrit dans son journal : on peut ainsi suivre une action d'un bout à l'autre.
// À l'étape 3, il renverra aussi vers la page de connexion quand la session manque.

// Outils de Next.js pour lire la requête et continuer le traitement.
import { NextResponse, type NextRequest } from 'next/server';

// Fonction appelée par Next.js.
export function proxy(request: NextRequest) {
  // On crée toujours un nouvel identifiant. Celui qu'enverrait le navigateur est ignoré, pour
  // qu'on ne puisse pas glisser de fausses valeurs dans nos journaux.
  const requestId = crypto.randomUUID();
  // Copie des en-têtes reçus, avec l'identifiant en plus.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);
  // La page reçoit l'identifiant dans les en-têtes de la requête.
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  // Le navigateur le reçoit aussi : utile pour signaler un problème précis.
  response.headers.set('x-request-id', requestId);
  return response;
}

// Adresses concernées : tout sauf les fichiers statiques, qui n'appellent jamais l'API.
export const config = {
  matcher: ['/((?!_next/static|_next/image|icon.svg|robots.txt).*)'],
};
