// Tests de la route /api/revalidate : secret, contenu de la demande et invalidation du cache.

// Invalidation simulée : on vérifie seulement les étiquettes demandées.
import { revalidateTag } from 'next/cache';
// Route testée.
import { POST } from './route';

// Simulation du module de cache de Next.js.
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));

// Secret de test (au moins 32 caractères, comme l'exige l'API).
const SECRET = 'secret-de-test-assez-long-pour-l-api-1234';

// Demande de rafraîchissement.
function request(body: unknown, authorization?: string): Request {
  return new Request('http://localhost:3000/api/revalidate', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(authorization ? { authorization } : {}),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

// Préparation et nettoyage.
beforeEach(() => {
  vi.mocked(revalidateTag).mockReset();
  vi.stubEnv('REVALIDATE_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/revalidate', () => {
  // Cas normal.
  it('invalide tout de suite les étiquettes demandées', async () => {
    const response = await POST(
      request({ contents: ['articles', 'reglages'] }, `Bearer ${SECRET}`),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ revalidated: ['articles', 'reglages'] });
    expect(revalidateTag).toHaveBeenCalledWith('articles', { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith('reglages', { expire: 0 });
  });

  // Mauvais secret ou pas de secret.
  it('refuse un appel sans le bon secret', async () => {
    for (const authorization of [undefined, 'Bearer mauvais', SECRET]) {
      const response = await POST(request({ contents: ['articles'] }, authorization));
      expect(response.status).toBe(401);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  // Route fermée tant que le secret n'est pas configuré.
  it('reste fermée sans secret configuré', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    const response = await POST(request({ contents: ['articles'] }, 'Bearer '));
    expect(response.status).toBe(503);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  // Contenu inconnu ou corps illisible.
  it('refuse une demande mal formée', async () => {
    for (const body of [{ contents: ['tout'] }, { contents: [] }, 'pas du json']) {
      const response = await POST(request(body, `Bearer ${SECRET}`));
      expect(response.status).toBe(400);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
