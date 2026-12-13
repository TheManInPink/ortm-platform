// Tests des lectures du site : pour qui l'API compte-t-elle chaque appel ?
// Une liste passe par le cache, au nom du serveur. Une recherche part sans cache, au nom du
// visiteur. L'API applique ses limites de débit d'après ces en-têtes.

// En-têtes de la requête du visiteur, simulés (Next.js les fournit pendant une vraie visite).
vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({ 'x-forwarded-for': '203.0.113.9', 'x-request-id': 'id-1234567' }),
}));

// Élément testé.
import { getArticles } from './data';

// Réponse GraphQL minimale : seule la forme de l'appel nous intéresse ici.
const RESPONSE = { data: { articles: { items: [], total: 0 }, categories: [], regions: [] } };

// Appel de fetch reçu par la fausse API, avec ses options.
type FetchInit = RequestInit & { next?: { revalidate?: number; tags?: string[] } };

// Remplace fetch et rend les options du seul appel attendu.
async function captureCall(load: () => Promise<unknown>): Promise<FetchInit> {
  const fetchMock = vi.fn(async (_url: string, _init: FetchInit) => Response.json(RESPONSE));
  vi.stubGlobal('fetch', fetchMock);
  await load();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  // Options du premier (et seul) appel.
  const init = fetchMock.mock.calls[0]?.[1];
  if (!init) throw new Error('fetch a été appelé sans options');
  return init;
}

// Secret partagé fixé pour chaque test, puis retiré.
beforeEach(() => vi.stubEnv('BFF_SHARED_SECRET', 'secret'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('lecture des articles', () => {
  // Liste sans recherche : cache de Next.js et clé du serveur seule.
  it('lit une liste au nom du serveur, avec le cache', async () => {
    const init = await captureCall(() => getArticles({ page: 1, category: 'economie' }));
    const headers = new Headers(init.headers);
    // La clé seule : toujours la même valeur, donc le cache n'est pas découpé par visiteur.
    expect(headers.get('x-bff-key')).toBe('secret');
    expect(headers.get('x-client-ip')).toBeNull();
    expect(headers.get('x-request-id')).toBeNull();
    // Étiquettes de cache, pour /api/revalidate.
    expect(init.next?.tags).toEqual(['articles', 'referentiels']);
    expect(init.cache).toBeUndefined();
  });

  // Recherche : sans cache, avec l'adresse du visiteur.
  it('envoie une recherche au nom du visiteur, sans cache', async () => {
    const init = await captureCall(() => getArticles({ page: 1, q: 'budget' }));
    const headers = new Headers(init.headers);
    // L'API comptera cette recherche pour ce visiteur seul.
    expect(headers.get('x-bff-key')).toBe('secret');
    expect(headers.get('x-client-ip')).toBe('203.0.113.9');
    expect(headers.get('x-request-id')).toBe('id-1234567');
    // Aucune mise en cache.
    expect(init.cache).toBe('no-store');
    expect(init.next).toBeUndefined();
  });
});
