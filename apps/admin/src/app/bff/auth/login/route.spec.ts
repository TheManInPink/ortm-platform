// @vitest-environment node
// Tests de la connexion par le BFF : les jetons partent dans des cookies HttpOnly et jamais dans
// la réponse, les refus de l'API sont recopiés, et les contrôles anti-CSRF s'appliquent.

// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { accessToken, CSRF, problem } from '../../../../../test/fixtures';
import { API, server } from '../../../../../test/msw';
import { nextRequest, sameOrigin, setCookies } from '../../../../../test/requests';
// Noms des cookies.
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '../../../../lib/session/session';
// Élément testé.
import { POST } from './route';

// Corps d'une connexion.
const CREDENTIALS = JSON.stringify({ identifier: 'admin', password: 'mot-de-passe' });

// Requête de connexion envoyée par la page.
function login(body = CREDENTIALS, headers = sameOrigin(CSRF)) {
  return nextRequest('/bff/auth/login', {
    method: 'POST',
    cookies: { [CSRF_COOKIE]: CSRF },
    headers: { ...headers, 'content-type': 'application/json' },
    body,
  });
}

describe('BFF /bff/auth/login', () => {
  // Cas normal.
  it('garde les jetons dans des cookies HttpOnly et ne les renvoie jamais', async () => {
    const access = accessToken(900);
    const refresh = 'session-de-test.secret-de-renouvellement';
    let seen: Headers | null = null;
    server.use(
      http.post(`${API}/auth/login`, ({ request }) => {
        seen = request.headers;
        return HttpResponse.json({ accessToken: access, refreshToken: refresh, expiresIn: 900 });
      }),
    );
    const response = await POST(login());
    expect(response.status).toBe(200);
    // Corps sans jeton.
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ connecte: true });
    expect(text).not.toContain(access);
    expect(text).not.toContain(refresh);
    // Cookies HttpOnly, Secure, SameSite=Lax.
    const cookies = setCookies(response);
    expect(cookies.get(ACCESS_COOKIE)).toContain(access);
    expect(cookies.get(REFRESH_COOKIE)).toContain(refresh);
    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, CSRF_COOKIE]) {
      expect(cookies.get(name)).toMatch(/HttpOnly/i);
      expect(cookies.get(name)).toMatch(/Secure/i);
      expect(cookies.get(name)).toMatch(/SameSite=Lax/i);
      expect(cookies.get(name)).toMatch(/Path=\//);
    }
    // Le jeton anti-CSRF change à la connexion.
    expect(cookies.get(CSRF_COOKIE)).not.toContain(CSRF);
    // L'API reçoit l'adresse du visiteur avec le secret partagé.
    const headers = seen as unknown as Headers;
    expect(headers.get('x-client-ip')).toBe('203.0.113.7');
    expect(headers.get('x-bff-key')).toBe('secret-partage-de-test');
  });

  // Code de double authentification demandé : le problème est recopié, aucun cookie posé.
  it('transmet la demande de code de vérification', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(problem(401, 'MFA_REQUISE', 'Code requis'), { status: 401 }),
      ),
    );
    const response = await POST(login());
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'MFA_REQUISE' });
    expect(setCookies(response).size).toBe(0);
  });

  // Trop d'essais : le délai à respecter suit.
  it('recopie le délai Retry-After après trop d’essais', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        HttpResponse.json(problem(429, 'TROP_DE_REQUETES', 'Trop de tentatives'), {
          status: 429,
          headers: { 'retry-after': '60' },
        }),
      ),
    );
    const response = await POST(login());
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
  });

  // Anti-CSRF : même la connexion l'exige (sinon un autre site pourrait connecter le
  // navigateur au compte de l'attaquant).
  it('refuse une connexion sans jeton anti-CSRF', async () => {
    const response = await POST(
      login(CREDENTIALS, { origin: 'http://localhost:3001', 'sec-fetch-site': 'same-origin' }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'JETON_CSRF' });
  });

  // Corps invalide : refusé avant l'API.
  it('refuse un corps invalide', async () => {
    const response = await POST(login(JSON.stringify({ identifier: 'a' })));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'VALIDATION' });
  });

  // API injoignable.
  it('répond 503 quand l’API ne répond pas', async () => {
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.error()));
    const response = await POST(login());
    expect(response.status).toBe(503);
  });
});
