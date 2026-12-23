// @vitest-environment node
// Tests de proxy.ts : identifiant de corrélation, cookie anti-CSRF, renouvellement automatique
// des jetons, redirection vers la connexion et adresses concernées.

// Outil de Next.js qui dit si le proxy s'exécute pour une adresse.
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { accessToken, CSRF, problem } from '../test/fixtures';
import { API, server } from '../test/msw';
import { nextRequest, setCookies } from '../test/requests';
// Mémoire des renouvellements, vidée entre les tests.
import { forgetRefreshes } from './lib/session/refresh';
// Noms des cookies.
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from './lib/session/session';
// Élément testé.
import { config, proxy } from './proxy';

// Format d'un UUID, comme ceux produits par crypto.randomUUID().
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Jeton de renouvellement de test.
const REFRESH = 'session-de-test.secret-de-test-assez-long';

// Cookies d'une session dont le jeton d'accès est encore bon.
function openSession(access = accessToken(600)) {
  return { [ACCESS_COOKIE]: access, [REFRESH_COOKIE]: REFRESH, [CSRF_COOKIE]: CSRF };
}

// Chaque test repart sans renouvellement en mémoire.
beforeEach(() => forgetRefreshes());

// Identifiant de corrélation.
describe('proxy : identifiant de requête', () => {
  // Cas normal.
  it('ajoute un identifiant à la réponse et le transmet à la page', async () => {
    const response = await proxy(nextRequest('/', { cookies: openSession() }));
    // Le navigateur reçoit un identifiant au bon format.
    const id = response.headers.get('x-request-id');
    expect(id).toMatch(UUID);
    // Next.js transmet à la page les en-têtes modifiés de la requête.
    expect(response.headers.get('x-middleware-request-x-request-id')).toBe(id);
    // Et la page peut le lire dans le navigateur.
    expect(response.headers.get('server-timing')).toBe(`requestId;desc="${id}"`);
    expect(response.headers.get('x-middleware-request-x-pathname')).toBe('/');
  });

  // Cas refusé.
  it('ignore l’identifiant envoyé par le navigateur', async () => {
    const request = nextRequest('/', {
      cookies: openSession(),
      headers: { 'x-request-id': 'valeur-choisie-par-le-navigateur' },
    });
    expect((await proxy(request)).headers.get('x-request-id')).toMatch(UUID);
  });

  // Deux visites ne partagent jamais le même identifiant.
  it('crée un identifiant différent à chaque requête', async () => {
    const first = await proxy(nextRequest('/', { cookies: openSession() }));
    const second = await proxy(nextRequest('/', { cookies: openSession() }));
    expect(first.headers.get('x-request-id')).not.toBe(second.headers.get('x-request-id'));
  });
});

// Jeton anti-CSRF.
describe('proxy : jeton anti-CSRF', () => {
  // Premier passage : un cookie est créé et la page le voit tout de suite.
  it('pose un cookie anti-CSRF HttpOnly quand il manque', async () => {
    const response = await proxy(nextRequest('/connexion'));
    const cookie = setCookies(response).get(CSRF_COOKIE);
    expect(cookie).toMatch(/^__Host-ortm-csrf=[A-Za-z0-9_-]{43};/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
    // La page reçoit le même jeton dans l'en-tête Cookie.
    const token = cookie?.split(';')[0]?.split('=')[1];
    expect(response.headers.get('x-middleware-request-cookie')).toContain(
      `${CSRF_COOKIE}=${token}`,
    );
  });

  // Cookie déjà présent : on n'y touche pas.
  it('garde le cookie anti-CSRF existant', async () => {
    const response = await proxy(nextRequest('/', { cookies: openSession() }));
    expect(setCookies(response).has(CSRF_COOKIE)).toBe(false);
  });
});

// Session.
describe('proxy : session', () => {
  // Pas de session : direction la connexion, avec la page demandée.
  it('envoie vers la connexion sans session, en gardant la page demandée', async () => {
    const response = await proxy(nextRequest('/articles?statut=BROUILLON'));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/connexion');
    expect(location.searchParams.get('suite')).toBe('/articles?statut=BROUILLON');
  });

  // La page de connexion reste ouverte sans session.
  it('laisse passer la page de connexion sans session', async () => {
    const response = await proxy(nextRequest('/connexion'));
    expect(response.headers.get('location')).toBeNull();
  });

  // Jeton expiré : renouvelé, et la page voit déjà le nouveau.
  it('renouvelle un jeton d’accès expiré', async () => {
    const fresh = accessToken(900);
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({
          accessToken: fresh,
          refreshToken: 'session-de-test.nouveau-secret-assez-long',
          expiresIn: 900,
        }),
      ),
    );
    const response = await proxy(
      nextRequest('/articles', { cookies: openSession(accessToken(-60)) }),
    );
    expect(response.headers.get('location')).toBeNull();
    // Le navigateur reçoit les nouveaux cookies.
    const cookies = setCookies(response);
    expect(cookies.get(ACCESS_COOKIE)).toContain(fresh);
    expect(cookies.get(REFRESH_COOKIE)).toContain('nouveau-secret');
    // La page reçoit le nouveau jeton dans cette même requête.
    expect(response.headers.get('x-middleware-request-cookie')).toContain(fresh);
  });

  // Plusieurs requêtes simultanées avec le même jeton : un seul renouvellement.
  it('ne renouvelle qu’une fois pour des requêtes simultanées', async () => {
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        calls += 1;
        return HttpResponse.json({
          accessToken: accessToken(900),
          refreshToken: 'session-de-test.nouveau-secret-assez-long',
          expiresIn: 900,
        });
      }),
    );
    const expired = openSession(accessToken(-60));
    await Promise.all([
      proxy(nextRequest('/', { cookies: expired })),
      proxy(nextRequest('/articles', { cookies: expired })),
      proxy(nextRequest('/compte', { cookies: expired })),
    ]);
    expect(calls).toBe(1);
  });

  // Session fermée côté API : cookies effacés, retour à la connexion.
  it('efface les cookies et renvoie à la connexion quand la session est fermée', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(problem(401, 'SESSION_INVALIDE', 'Session invalide'), { status: 401 }),
      ),
    );
    const response = await proxy(nextRequest('/', { cookies: openSession(accessToken(-60)) }));
    expect(response.status).toBe(307);
    expect(setCookies(response).get(REFRESH_COOKIE)).toMatch(/Max-Age=0/i);
  });

  // API injoignable : on laisse passer, la page affichera la panne.
  it('laisse passer quand l’API ne répond pas', async () => {
    server.use(http.post(`${API}/auth/refresh`, () => HttpResponse.error()));
    const response = await proxy(nextRequest('/', { cookies: openSession(accessToken(-60)) }));
    expect(response.headers.get('location')).toBeNull();
    expect(setCookies(response).has(REFRESH_COOKIE)).toBe(false);
  });
});

// Adresses concernées.
describe('proxy : adresses concernées', () => {
  // Les pages passent par le proxy.
  it('s’exécute pour les pages', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/' })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, url: '/articles/un-titre' })).toBe(true);
  });

  // Les fichiers statiques et le BFF n'en ont pas besoin.
  it('ne s’exécute pas pour les fichiers statiques ni pour le BFF', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/_next/static/chunks/app.js' })).toBe(
      false,
    );
    expect(unstable_doesMiddlewareMatch({ config, url: '/icon.svg' })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config, url: '/bff/api/admin/media' })).toBe(false);
  });
});
