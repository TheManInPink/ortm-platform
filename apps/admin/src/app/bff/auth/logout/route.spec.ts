// @vitest-environment node
// Tests de la déconnexion : l'API ferme la session, les cookies sont effacés, et une panne de
// l'API n'empêche pas de quitter le back-office.

// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { accessToken, CSRF } from '../../../../../test/fixtures';
import { API, server } from '../../../../../test/msw';
import { nextRequest, sameOrigin, setCookies } from '../../../../../test/requests';
// Noms des cookies.
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '../../../../lib/session/session';
// Élément testé.
import { POST } from './route';

// Requête de déconnexion avec une session ouverte.
function logout(headers = sameOrigin(CSRF)) {
  return nextRequest('/bff/auth/logout', {
    method: 'POST',
    cookies: {
      [ACCESS_COOKIE]: accessToken(600),
      [REFRESH_COOKIE]: 'session.secret-assez-long',
      [CSRF_COOKIE]: CSRF,
    },
    headers,
  });
}

describe('BFF /bff/auth/logout', () => {
  // Cas normal.
  it('ferme la session dans l’API et efface les cookies', async () => {
    let closed = false;
    server.use(
      http.post(`${API}/auth/logout`, () => {
        closed = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const response = await POST(logout());
    expect(response.status).toBe(204);
    expect(closed).toBe(true);
    const cookies = setCookies(response);
    expect(cookies.get(ACCESS_COOKIE)).toMatch(/Max-Age=0/i);
    expect(cookies.get(REFRESH_COOKIE)).toMatch(/Max-Age=0/i);
    // Nouveau jeton anti-CSRF.
    expect(cookies.get(CSRF_COOKIE)).not.toContain(CSRF);
  });

  // API en panne : on efface quand même les cookies.
  it('efface les cookies même si l’API ne répond pas', async () => {
    server.use(http.post(`${API}/auth/logout`, () => HttpResponse.error()));
    const response = await POST(logout());
    expect(response.status).toBe(204);
    expect(setCookies(response).get(REFRESH_COOKIE)).toMatch(/Max-Age=0/i);
  });

  // Un autre site ne peut pas déconnecter quelqu'un.
  it('refuse une déconnexion venue d’un autre site', async () => {
    const response = await POST(
      logout({ origin: 'https://site-pirate.example', 'x-csrf-token': CSRF }),
    );
    expect(response.status).toBe(403);
  });
});
