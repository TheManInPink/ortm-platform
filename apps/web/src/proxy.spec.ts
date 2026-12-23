// Tests de proxy.ts : identifiant de corrélation, redirections de l'ancien site et adresses
// concernées. L'API est simulée en remplaçant fetch.

// Requête Next.js construite à la main.
import { NextRequest } from 'next/server';
// Outil de Next.js qui dit si le proxy s'exécute pour une adresse.
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
// Éléments testés.
import { clearRedirectCache, config, isSitePath, proxy } from './proxy';

// Format d'un UUID, comme ceux produits par crypto.randomUUID().
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Fausse fonction fetch, remplacée avant chaque test.
const fetchMock = vi.fn<typeof fetch>();

// Réponse JSON de la fausse API.
function apiResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// Avant chaque test : mémoire vide et fetch simulé (par défaut, aucune redirection).
beforeEach(() => {
  clearRedirectCache();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(apiResponse({ message: 'Aucune redirection' }, 404));
  vi.stubGlobal('fetch', fetchMock);
});

// Après chaque test : fetch d'origine et variables d'environnement remises en place.
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Identifiant de corrélation.
describe('proxy : identifiant de requête', () => {
  // Cas normal.
  it('ajoute un identifiant à la réponse et le transmet à la page', async () => {
    // Visite de la page d'accueil.
    const response = await proxy(new NextRequest('http://localhost:3000/'));
    // Le visiteur reçoit un identifiant au bon format.
    const id = response.headers.get('x-request-id');
    expect(id).toMatch(UUID);
    // Next.js transmet à la page les en-têtes modifiés de la requête.
    expect(response.headers.get('x-middleware-request-x-request-id')).toBe(id);
    // Et la page peut le lire dans le navigateur.
    expect(response.headers.get('server-timing')).toBe(`requestId;desc="${id}"`);
  });

  // Cas refusé.
  it('ignore l’identifiant envoyé par le visiteur', async () => {
    // Le visiteur essaie d'imposer sa propre valeur.
    const request = new NextRequest('http://localhost:3000/', {
      headers: { 'x-request-id': 'valeur-choisie-par-le-visiteur' },
    });
    // On en crée un nouveau à la place.
    expect((await proxy(request)).headers.get('x-request-id')).toMatch(UUID);
  });

  // Deux visites ne partagent jamais le même identifiant.
  it('crée un identifiant différent à chaque requête', async () => {
    // Deux visites successives.
    const first = await proxy(new NextRequest('http://localhost:3000/'));
    const second = await proxy(new NextRequest('http://localhost:3000/'));
    // Valeurs distinctes.
    expect(first.headers.get('x-request-id')).not.toBe(second.headers.get('x-request-id'));
  });
});

// Redirections de l'ancien site.
describe('proxy : redirections', () => {
  // Cas normal : redirection définitive.
  it('redirige une ancienne adresse avec le code 301 donné par l’API', async () => {
    // L'API connaît cette ancienne adresse.
    vi.stubEnv('API_URL', 'http://api.test');
    fetchMock.mockResolvedValue(
      apiResponse({ toPath: '/articles/nouveau-titre', statusCode: 301 }),
    );
    // Visite de l'ancienne adresse, avec ses paramètres.
    const response = await proxy(new NextRequest('http://localhost:3000/index.php?id=12'));
    // Redirection 301 vers la nouvelle page, sur le même site.
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('http://localhost:3000/articles/nouveau-titre');
    expect(response.headers.get('x-request-id')).toMatch(UUID);
    // L'API a reçu le chemin complet, paramètres compris.
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'http://api.test/api/v1/redirects/resolve?path=%2Findex.php%3Fid%3D12',
    );
  });

  // Redirection temporaire.
  it('garde le code 302 d’une redirection temporaire', async () => {
    fetchMock.mockResolvedValue(apiResponse({ toPath: '/communiques', statusCode: 302 }));
    const response = await proxy(new NextRequest('http://localhost:3000/conseil'));
    expect(response.status).toBe(302);
  });

  // Mémoire : la même adresse ne déclenche qu'un appel.
  it('garde la réponse en mémoire, même quand il n’y a pas de redirection', async () => {
    // Deux visites de la même adresse inconnue.
    await proxy(new NextRequest('http://localhost:3000/page-disparue'));
    const response = await proxy(new NextRequest('http://localhost:3000/page-disparue'));
    // La page suit son cours (Next.js affichera la 404), et l'API n'a été appelée qu'une fois.
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Pages du nouveau site : aucun appel.
  it('ne demande rien à l’API pour les pages du nouveau site', async () => {
    for (const path of ['/', '/articles', '/articles/un-titre', '/communiques?annee=2026'])
      await proxy(new NextRequest(`http://localhost:3000${path}`));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Panne de l'API : le site continue.
  it('laisse passer la requête si l’API ne répond pas', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const response = await proxy(new NextRequest('http://localhost:3000/ancienne-page'));
    expect(response.status).toBe(200);
  });

  // Sécurité : jamais de redirection vers un autre site.
  it('refuse une destination qui sortirait du site', async () => {
    fetchMock.mockResolvedValue(apiResponse({ toPath: '//site-pirate.example', statusCode: 301 }));
    const response = await proxy(new NextRequest('http://localhost:3000/piege'));
    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  // Les formulaires (POST) ne sont jamais redirigés.
  it('ne cherche pas de redirection pour un envoi de formulaire', async () => {
    await proxy(new NextRequest('http://localhost:3000/ancien-formulaire', { method: 'POST' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Adresse du visiteur transmise avec le secret partagé.
  it('transmet l’adresse du visiteur à l’API avec le secret partagé', async () => {
    vi.stubEnv('BFF_SHARED_SECRET', 'secret-partage-de-test-assez-long');
    await proxy(
      new NextRequest('http://localhost:3000/vieux-lien', {
        headers: { 'x-forwarded-for': '203.0.113.7' },
      }),
    );
    // En-têtes envoyés à l'API.
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get('x-client-ip')).toBe('203.0.113.7');
    expect(headers.get('x-bff-key')).toBe('secret-partage-de-test-assez-long');
    expect(headers.get('x-request-id')).toMatch(UUID);
  });
});

// Pages du nouveau site.
describe('isSitePath', () => {
  it('reconnaît les pages du nouveau site et rien d’autre', () => {
    expect(isSitePath('/')).toBe(true);
    expect(isSitePath('/articles')).toBe(true);
    expect(isSitePath('/regions/kayes')).toBe(true);
    expect(isSitePath('/sitemap.xml')).toBe(true);
    // Un début de mot ne suffit pas.
    expect(isSitePath('/articles-anciens')).toBe(false);
    expect(isSitePath('/index.php')).toBe(false);
  });
});

// Adresses concernées.
describe('proxy : adresses concernées', () => {
  // Les pages passent par le proxy.
  it('s’exécute pour les pages', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/' })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, url: '/articles/un-titre' })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, url: '/index.php' })).toBe(true);
  });

  // Les fichiers statiques n'en ont pas besoin.
  it('ne s’exécute pas pour les fichiers statiques', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/_next/static/chunks/app.js' })).toBe(
      false,
    );
    expect(unstable_doesMiddlewareMatch({ config, url: '/icon.svg' })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config, url: '/sitemap.xml' })).toBe(false);
  });
});
