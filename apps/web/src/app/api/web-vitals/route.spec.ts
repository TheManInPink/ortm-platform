// @vitest-environment node
// Route des mesures de vitesse : contrôle, puis transmission à l'API.

// Route testée.
import { POST } from './route';

// Lot valable.
const batch = { page: 'article', metrics: [{ name: 'LCP', value: 1200 }] };
// Fausse API.
const api = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }));
// Envoi fait par une page du site.
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost:3000/api/web-vitals', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '41.73.1.2', ...headers },
      body: JSON.stringify(body),
    }),
  );

// Remise à zéro.
beforeEach(() => {
  api.mockClear();
  vi.stubGlobal('fetch', api);
  vi.stubEnv('BFF_SHARED_SECRET', 'secret-du-serveur');
  vi.stubEnv('API_URL', 'http://api.test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// Cas normal : l'API reconnaît le serveur du site, et ne voit pas le visiteur.
it('transmet le lot sans l’adresse du visiteur', async () => {
  expect((await post(batch)).status).toBe(204);
  const [url, init] = api.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('http://api.test/api/v1/web-vitals');
  expect(JSON.parse(init.body as string)).toEqual(batch);
  const headers = new Headers(init.headers);
  expect(headers.get('x-bff-key')).toBe('secret-du-serveur');
  expect(headers.get('x-client-ip')).toBeNull();
});

// Refus.
it('refuse un autre site et une forme inattendue, sans appeler l’API', async () => {
  expect((await post(batch, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  expect((await post({ ...batch, courriel: 'awa@ortm.test' })).status).toBe(400);
  expect(api).not.toHaveBeenCalled();
});

// Une API en panne ne se voit pas chez le visiteur.
it('répond 204 même si l’API ne répond pas', async () => {
  api.mockRejectedValueOnce(new Error('panne'));
  expect((await post(batch)).status).toBe(204);
});
