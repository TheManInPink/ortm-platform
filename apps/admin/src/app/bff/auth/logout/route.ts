// Déconnexion : l'API ferme la session, puis on efface les cookies du navigateur.

// Requête et réponse de Next.js.
import { NextResponse, type NextRequest } from 'next/server';
// Outils du BFF.
import { callWithSession, rejectForgery } from '../../../../lib/server/bff';
// Règles de la session.
import { clearSession, newCsrfToken, writeCsrf } from '../../../../lib/session/session';

// Déconnexion.
export async function POST(request: NextRequest): Promise<NextResponse> {
  // Un autre site ne doit pas pouvoir déconnecter quelqu'un.
  const rejected = rejectForgery(request);
  if (rejected) return rejected;
  // On demande à l'API de fermer la session. Même si elle ne répond pas, on efface les
  // cookies : le navigateur ne peut plus rien faire avec, et la session expirera seule.
  await callWithSession(request, '/auth/logout', { method: 'POST' }).catch(() => null);
  // Réponse vide.
  const response = new NextResponse(null, {
    status: 204,
    headers: { 'cache-control': 'no-store' },
  });
  // Plus aucun jeton dans le navigateur.
  clearSession(response.cookies);
  // Nouveau jeton anti-CSRF, sans lien avec la session terminée.
  writeCsrf(response.cookies, newCsrfToken());
  return response;
}
