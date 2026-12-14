// @vitest-environment node
// Tests de la passerelle du BFF : liste des routes permises, contrôles anti-CSRF (origine et
// jeton), transmission à l'API avec le jeton de la session, renouvellement automatique et
// réactions aux pannes.

// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { accessToken, ARTICLE_ID, articleOf, CSRF, problem } from '../../../../../test/fixtures';
import { API, server } from '../../../../../test/msw';
import { nextRequest, sameOrigin, setCookies } from '../../../../../test/requests';
// Mémoire des renouvellements, vidée entre les tests.
import { forgetRefreshes } from '../../../../lib/session/refresh';
// Noms des cookies.
import { ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE } from '../../../../lib/session/session';
// Élément testé.
import { DELETE, GET, PATCH, POST, PUT } from './route';

// Jeton de renouvellement de test (« session.secret »).
const REFRESH = 'session-de-test.secret-de-test-assez-long';

// Contexte donné par Next.js : les morceaux du chemin après /bff/api/.
function context(path: string) {
  return { params: Promise.resolve({ path: path.split('/') }) };
}

// Cookies d'une session valide.
function sessionCookies(access = accessToken(600)) {
  return { [ACCESS_COOKIE]: access, [REFRESH_COOKIE]: REFRESH, [CSRF_COOKIE]: CSRF };
}

describe('BFF /bff/api/*', () => {
  // Chaque test repart sans renouvellement en mémoire.
  beforeEach(() => forgetRefreshes());

  // Liste blanche : le journal et les abonnés se lisent seulement côté serveur.
  it('refuse une route qui n’est pas dans la liste', async () => {
    for (const path of ['admin/audit-logs', 'admin/newsletter/subscribers']) {
      const response = await GET(
        nextRequest(`/bff/api/${path}`, { cookies: sessionCookies() }),
        context(path),
      );
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: 'INTROUVABLE' });
    }
  });

  // Remplacement complet (PUT) : permissions d'un compte, avec son corps.
  it('transmet un remplacement PUT des permissions d’un compte', async () => {
    const user = '0193f5a4-0000-7000-8000-0000000000b1';
    let received: unknown = null;
    server.use(
      http.put(`${API}/admin/users/${user}/permissions`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ id: user, grants: [] });
      }),
    );
    const response = await PUT(
      nextRequest(`/bff/api/admin/users/${user}/permissions`, {
        method: 'PUT',
        cookies: sessionCookies(),
        headers: { ...sameOrigin(CSRF), 'content-type': 'application/json' },
        body: JSON.stringify({ grants: [{ permission: 'audit:read', expiresAt: null }] }),
      }),
      context(`admin/users/${user}/permissions`),
    );
    expect(response.status).toBe(200);
    expect(received).toEqual({ grants: [{ permission: 'audit:read', expiresAt: null }] });
    // PUT n'est pas permis partout : un compte se modifie par PATCH.
    const refused = await PUT(
      nextRequest(`/bff/api/admin/users/${user}`, {
        method: 'PUT',
        cookies: sessionCookies(),
        headers: sameOrigin(CSRF),
      }),
      context(`admin/users/${user}`),
    );
    expect(refused.status).toBe(405);
  });

  // Régie des directs : seules les commandes connues passent, et la clé se lit en GET seulement.
  it('laisse passer les commandes de la régie et rien d’autre', async () => {
    const live = '0193f5a4-0000-7000-8000-0000000000d1';
    server.use(
      http.post(`${API}/admin/lives/${live}/start`, () =>
        HttpResponse.json({ status: 'EN_DIRECT' }),
      ),
    );
    // Commande connue.
    const started = await POST(
      nextRequest(`/bff/api/admin/lives/${live}/start`, {
        method: 'POST',
        cookies: sessionCookies(),
        headers: sameOrigin(CSRF),
      }),
      context(`admin/lives/${live}/start`),
    );
    expect(started.status).toBe(200);
    // Commande inconnue.
    const unknown = await POST(
      nextRequest(`/bff/api/admin/lives/${live}/supprimer`, {
        method: 'POST',
        cookies: sessionCookies(),
        headers: sameOrigin(CSRF),
      }),
      context(`admin/lives/${live}/supprimer`),
    );
    expect(unknown.status).toBe(404);
    // La clé ne se modifie pas.
    const ingest = await POST(
      nextRequest(`/bff/api/admin/lives/${live}/ingest`, {
        method: 'POST',
        cookies: sessionCookies(),
        headers: sameOrigin(CSRF),
      }),
      context(`admin/lives/${live}/ingest`),
    );
    expect(ingest.status).toBe(405);
  });

  // Méthode non permise sur une route connue.
  it('refuse une méthode non permise', async () => {
    const response = await DELETE(
      nextRequest('/bff/api/admin/articles', {
        method: 'DELETE',
        cookies: sessionCookies(),
        headers: sameOrigin(CSRF),
      }),
      context('admin/articles'),
    );
    expect(response.status).toBe(405);
  });

  // Anti-CSRF : pas d'origine.
  it('refuse une modification sans en-tête Origin', async () => {
    const response = await POST(
      nextRequest('/bff/api/admin/articles', {
        method: 'POST',
        cookies: sessionCookies(),
        headers: { 'x-csrf-token': CSRF },
        body: '{}',
      }),
      context('admin/articles'),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORIGINE_REFUSEE' });
  });

  // Anti-CSRF : requête envoyée par un autre site.
  it('refuse une modification venue d’un autre site', async () => {
    const response = await POST(
      nextRequest('/bff/api/admin/articles', {
        method: 'POST',
        cookies: sessionCookies(),
        headers: {
          origin: 'https://site-pirate.example',
          'sec-fetch-site': 'cross-site',
          'x-csrf-token': CSRF,
        },
        body: '{}',
      }),
      context('admin/articles'),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORIGINE_REFUSEE' });
  });

  // Anti-CSRF : bonne origine, mauvais jeton.
  it('refuse une modification sans le bon jeton anti-CSRF', async () => {
    const response = await PATCH(
      nextRequest(`/bff/api/admin/articles/${ARTICLE_ID}`, {
        method: 'PATCH',
        cookies: sessionCookies(),
        headers: sameOrigin('X'.repeat(43)),
        body: '{}',
      }),
      context(`admin/articles/${ARTICLE_ID}`),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'JETON_CSRF' });
  });

  // Lecture : le jeton du cookie part vers l'API, jamais vers le navigateur.
  it('transmet une lecture avec le jeton de la session et l’adresse du visiteur', async () => {
    const access = accessToken(600);
    let seen: Headers | null = null;
    server.use(
      http.get(`${API}/admin/articles`, ({ request }) => {
        seen = request.headers;
        // Les paramètres d'URL suivent.
        expect(new URL(request.url).searchParams.get('status')).toBe('BROUILLON');
        return HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20, pageCount: 0 });
      }),
    );
    const response = await GET(
      nextRequest('/bff/api/admin/articles?status=BROUILLON', { cookies: sessionCookies(access) }),
      context('admin/articles'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ total: 0 });
    // En-têtes reçus par l'API.
    const headers = seen as unknown as Headers;
    expect(headers.get('authorization')).toBe(`Bearer ${access}`);
    expect(headers.get('x-bff-key')).toBe('secret-partage-de-test');
    expect(headers.get('x-client-ip')).toBe('203.0.113.7');
    // Les cookies du navigateur ne partent jamais vers l'API.
    expect(headers.get('cookie')).toBeNull();
  });

  // Modification : corps, type et clé d'idempotence transmis ; statut et en-têtes recopiés.
  it('transmet une création avec son corps et sa clé d’idempotence', async () => {
    let received: { body: unknown; key: string | null } | null = null;
    server.use(
      http.post(`${API}/admin/articles`, async ({ request }) => {
        received = { body: await request.json(), key: request.headers.get('idempotency-key') };
        return HttpResponse.json(articleOf(), {
          status: 201,
          headers: { 'idempotent-replayed': 'false', 'x-request-id': 'req-api' },
        });
      }),
    );
    const response = await POST(
      nextRequest('/bff/api/admin/articles', {
        method: 'POST',
        cookies: sessionCookies(),
        headers: {
          ...sameOrigin(CSRF),
          'content-type': 'application/json',
          'idempotency-key': 'cle-1',
        },
        body: JSON.stringify({ title: 'Un titre' }),
      }),
      context('admin/articles'),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get('idempotent-replayed')).toBe('false');
    expect(response.headers.get('x-request-id')).toBe('req-api');
    expect(received).toEqual({ body: { title: 'Un titre' }, key: 'cle-1' });
  });

  // Erreur de l'API recopiée telle quelle (ici un conflit de version).
  it('recopie les erreurs de l’API, dont le conflit 409', async () => {
    server.use(
      http.patch(`${API}/admin/articles/${ARTICLE_ID}`, () =>
        HttpResponse.json(problem(409, 'VERSION_OBSOLETE', 'Version obsolète'), {
          status: 409,
          headers: { 'content-type': 'application/problem+json' },
        }),
      ),
    );
    const response = await PATCH(
      nextRequest(`/bff/api/admin/articles/${ARTICLE_ID}`, {
        method: 'PATCH',
        cookies: sessionCookies(),
        headers: { ...sameOrigin(CSRF), 'content-type': 'application/json' },
        body: JSON.stringify({ version: 1 }),
      }),
      context(`admin/articles/${ARTICLE_ID}`),
    );
    expect(response.status).toBe(409);
    expect(response.headers.get('content-type')).toBe('application/problem+json');
    expect(await response.json()).toMatchObject({ code: 'VERSION_OBSOLETE' });
  });

  // Jeton expiré : renouvelé avant l'appel, nouveaux cookies pour le navigateur.
  it('renouvelle un jeton expiré avant d’appeler l’API', async () => {
    const fresh = accessToken(900);
    let refreshes = 0;
    let usedToken: string | null = null;
    server.use(
      http.post(`${API}/auth/refresh`, async ({ request }) => {
        refreshes += 1;
        expect(await request.json()).toEqual({ refreshToken: REFRESH });
        return HttpResponse.json({
          accessToken: fresh,
          refreshToken: 'session-de-test.nouveau-secret-assez-long',
          expiresIn: 900,
        });
      }),
      http.get(`${API}/auth/me`, ({ request }) => {
        usedToken = request.headers.get('authorization');
        return HttpResponse.json({ id: 'id-test' });
      }),
    );
    const response = await GET(
      nextRequest('/bff/api/auth/me', { cookies: sessionCookies(accessToken(-60)) }),
      context('auth/me'),
    );
    expect(response.status).toBe(200);
    expect(refreshes).toBe(1);
    expect(usedToken).toBe(`Bearer ${fresh}`);
    // Nouveaux cookies : HttpOnly, Secure, SameSite=Lax.
    const cookies = setCookies(response);
    expect(cookies.get(ACCESS_COOKIE)).toContain(fresh);
    for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
      expect(cookies.get(name)).toMatch(/HttpOnly/i);
      expect(cookies.get(name)).toMatch(/Secure/i);
      expect(cookies.get(name)).toMatch(/SameSite=Lax/i);
    }
  });

  // Jeton refusé par l'API (session révoquée entre-temps) : un renouvellement puis un essai.
  it('renouvelle et recommence une fois quand l’API refuse le jeton', async () => {
    const fresh = accessToken(900);
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json({ accessToken: fresh, refreshToken: 'x.nouveau-secret', expiresIn: 900 }),
      ),
      http.get(`${API}/auth/me`, ({ request }) => {
        calls += 1;
        if (request.headers.get('authorization') !== `Bearer ${fresh}`)
          return HttpResponse.json(problem(401, 'NON_AUTHENTIFIE', 'Jeton refusé'), {
            status: 401,
          });
        return HttpResponse.json({ id: 'id-test' });
      }),
    );
    const response = await GET(
      nextRequest('/bff/api/auth/me', { cookies: sessionCookies() }),
      context('auth/me'),
    );
    expect(response.status).toBe(200);
    expect(calls).toBe(2);
  });

  // Mot de passe redemandé et faux : ce n'est pas la session qui est refusée. Ni
  // renouvellement, ni nouvel essai (il compterait comme une tentative de plus), ni cookies
  // effacés : l'erreur de l'API est recopiée.
  it('garde la session quand une réauthentification échoue', async () => {
    let refreshes = 0;
    let calls = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshes += 1;
        return HttpResponse.json({
          accessToken: accessToken(900),
          refreshToken: 'x.y',
          expiresIn: 900,
        });
      }),
      http.post(`${API}/admin/super-admin/transfer`, () => {
        calls += 1;
        return HttpResponse.json(
          problem(401, 'REAUTHENTIFICATION', 'Mot de passe ou code incorrect'),
          { status: 401 },
        );
      }),
    );
    const response = await POST(
      nextRequest('/bff/api/admin/super-admin/transfer', {
        method: 'POST',
        cookies: sessionCookies(),
        headers: { ...sameOrigin(CSRF), 'content-type': 'application/json' },
        body: JSON.stringify({ targetUserId: ARTICLE_ID, password: 'faux', otp: '000000' }),
      }),
      context('admin/super-admin/transfer'),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'REAUTHENTIFICATION' });
    expect(refreshes).toBe(0);
    expect(calls).toBe(1);
    expect(setCookies(response).size).toBe(0);
  });

  // Session fermée côté API : 401 clair, cookies effacés.
  it('efface les cookies quand la session est fermée', async () => {
    server.use(
      http.post(`${API}/auth/refresh`, () =>
        HttpResponse.json(problem(401, 'SESSION_INVALIDE', 'Session invalide'), { status: 401 }),
      ),
    );
    const response = await GET(
      nextRequest('/bff/api/auth/me', { cookies: sessionCookies(accessToken(-60)) }),
      context('auth/me'),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'SESSION_EXPIREE' });
    const cookies = setCookies(response);
    expect(cookies.get(ACCESS_COOKIE)).toMatch(/Max-Age=0/i);
    expect(cookies.get(REFRESH_COOKIE)).toMatch(/Max-Age=0/i);
    // L'attribut Secure reste présent : sans lui, le navigateur garderait un cookie __Host-.
    expect(cookies.get(REFRESH_COOKIE)).toMatch(/Secure/i);
  });

  // Aucun cookie : 401 sans appeler l'API.
  it('répond 401 sans session', async () => {
    const response = await GET(nextRequest('/bff/api/auth/me'), context('auth/me'));
    expect(response.status).toBe(401);
  });

  // API en panne : 503.
  it('répond 503 quand l’API ne répond pas', async () => {
    server.use(http.get(`${API}/categories`, () => HttpResponse.error()));
    const response = await GET(
      nextRequest('/bff/api/categories', { cookies: sessionCookies() }),
      context('categories'),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'API_INDISPONIBLE' });
  });
});
