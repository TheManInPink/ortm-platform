// Connexion : le navigateur envoie identifiant, mot de passe et, si l'API le demande, le code
// de double authentification. Les jetons reçus de l'API partent dans des cookies HttpOnly :
// la réponse envoyée au navigateur n'en contient aucun.

// Requête et réponse de Next.js.
import { NextResponse, type NextRequest } from 'next/server';
// Schéma de connexion partagé avec l'API.
import { loginSchema } from '@ortm/domain';
// Outils du BFF.
import { problemResponse, rejectForgery } from '../../../../lib/server/bff';
// Règles de la session.
import { newCsrfToken, writeCsrf, writeSession } from '../../../../lib/session/session';
// Appel à l'API.
import { fetchApi, upstreamHeaders } from '../../../../lib/session/upstream';
// Formes des réponses.
import type { Problem, TokenPair } from '../../../../lib/types';

// Connexion.
export async function POST(request: NextRequest): Promise<NextResponse> {
  // Même avant la connexion, on vérifie l'origine et le jeton anti-CSRF : sinon un autre site
  // pourrait connecter le navigateur à un compte choisi par l'attaquant.
  const rejected = rejectForgery(request);
  if (rejected) return rejected;
  // Corps validé avec le schéma de l'API.
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return problemResponse(
      400,
      'VALIDATION',
      'Renseignez votre identifiant et votre mot de passe.',
    );
  // Appel à l'API.
  let response: Response;
  try {
    // En-têtes du visiteur (adresse, navigateur), sans jeton.
    const headers = upstreamHeaders(request.headers);
    headers.set('content-type', 'application/json');
    response = await fetchApi('/auth/login', {
      method: 'POST',
      headers,
      body: JSON.stringify(parsed.data),
    });
  } catch {
    // API injoignable.
    return problemResponse(503, 'API_INDISPONIBLE', 'Le service ne répond pas. Réessayez.');
  }
  // Refus (identifiants faux, code demandé, trop d'essais...) : on recopie le problème.
  if (!response.ok) {
    // Corps de l'erreur.
    const problem = (await response.json().catch(() => ({}))) as Partial<Problem>;
    const result = problemResponse(
      response.status,
      problem.code ?? 'ERREUR',
      problem.detail ?? 'Connexion impossible.',
    );
    // Délai à respecter après trop d'essais.
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter) result.headers.set('retry-after', retryAfter);
    return result;
  }
  // Jetons reçus de l'API.
  const tokens = (await response.json()) as TokenPair;
  // Réponse sans aucun jeton.
  const result = NextResponse.json(
    { connecte: true },
    { headers: { 'cache-control': 'no-store' } },
  );
  // Jetons dans les cookies HttpOnly.
  writeSession(result.cookies, tokens);
  // Nouveau jeton anti-CSRF pour la session qui commence.
  writeCsrf(result.cookies, newCsrfToken());
  return result;
}
