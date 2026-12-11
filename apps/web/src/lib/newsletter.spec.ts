// Tests des actions serveur de la lettre d'information. L'API est simulée en remplaçant fetch,
// et les en-têtes de Next.js sont simulés.

// Éléments testés.
import { confirmSubscription, subscribeToNewsletter } from './newsletter';
// État de départ.
import { initialNewsletterState } from './newsletter-state';

// En-têtes de la requête du visiteur.
vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({ 'x-forwarded-for': '203.0.113.5', 'x-request-id': 'id-test-123' }),
}));

// Fausse fonction fetch.
const fetchMock = vi.fn<typeof fetch>();

// Formulaire rempli.
function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// Préparation et nettoyage.
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('API_URL', 'http://api.test');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('inscription à la lettre', () => {
  // Saisie fausse : rien n'est envoyé.
  it('désigne le champ en cause sans appeler l’API', async () => {
    const noConsent = await subscribeToNewsletter(
      initialNewsletterState,
      form({ email: 'awa@exemple.ml' }),
    );
    expect(noConsent).toMatchObject({ status: 'error', field: 'consent' });
    const badEmail = await subscribeToNewsletter(
      initialNewsletterState,
      form({ email: 'pas-une-adresse', consent: 'oui' }),
    );
    expect(badEmail).toMatchObject({ status: 'error', field: 'email' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Cas normal.
  it('envoie l’adresse et le consentement, avec l’adresse du visiteur', async () => {
    vi.stubEnv('BFF_SHARED_SECRET', 'secret-partage');
    fetchMock.mockResolvedValue(new Response(null, { status: 202 }));
    const state = await subscribeToNewsletter(
      initialNewsletterState,
      form({ email: 'awa@exemple.ml', consent: 'oui' }),
    );
    expect(state.status).toBe('success');
    // Requête envoyée à l'API.
    const request = fetchMock.mock.calls[0]?.[0] as Request;
    expect(request.url).toBe('http://api.test/api/v1/newsletter/subscribe');
    expect(await request.json()).toEqual({ email: 'awa@exemple.ml', consent: true });
    expect(request.headers.get('x-client-ip')).toBe('203.0.113.5');
    expect(request.headers.get('x-bff-key')).toBe('secret-partage');
  });

  // Trop de demandes.
  it('explique la limite de débit', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));
    const state = await subscribeToNewsletter(
      initialNewsletterState,
      form({ email: 'awa@exemple.ml', consent: 'oui' }),
    );
    expect(state).toMatchObject({ status: 'error', message: expect.stringContaining('minute') });
  });

  // API injoignable.
  it('reste poli quand l’API ne répond pas', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const state = await subscribeToNewsletter(
      initialNewsletterState,
      form({ email: 'awa@exemple.ml', consent: 'oui' }),
    );
    expect(state).toMatchObject({
      status: 'error',
      message: expect.stringContaining('indisponible'),
    });
  });
});

describe('confirmation', () => {
  // Jeton trop court : inutile d'appeler l'API.
  it('refuse un lien incomplet', async () => {
    expect(await confirmSubscription('court')).toMatchObject({ status: 'error' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Lien expiré.
  it('signale un lien qui n’est plus valable', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 400 }));
    expect(await confirmSubscription('x'.repeat(43))).toMatchObject({
      status: 'error',
      message: expect.stringContaining('plus valable'),
    });
  });

  // Cas normal.
  it('confirme l’inscription', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await confirmSubscription('x'.repeat(43))).toMatchObject({ status: 'success' });
  });
});
