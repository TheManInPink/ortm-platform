// Tests du service qui demande au site public de rafraîchir ses pages. L'appel HTTP est
// simulé : aucun réseau.

// Configuration validée, comme au démarrage de l'API.
import { loadEnv, type Env } from '../config/env.js';
// Service testé.
import { RevalidationService } from './revalidation.service.js';

// Secret de test, assez long pour passer la validation.
const SECRET = 'secret-de-rafraichissement-de-test-0123456789';

// Configuration minimale, avec ou sans réglages de rafraîchissement.
function env(extra: Record<string, string> = {}): Env {
  return loadEnv({
    DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
    JWT_SECRET: 'x'.repeat(40),
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    PUBLIC_WEB_URL: 'http://site.test',
    ...extra,
  });
}

// Le faux fetch est remis à zéro après chaque test.
afterEach(() => vi.restoreAllMocks());

// Envoi de la demande.
describe('rafraîchissement du site', () => {
  // Cas normal.
  it('appelle la route du site avec le secret dans l’en-tête et la liste des contenus', async () => {
    // Le site accepte.
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    // Envoi.
    const service = new RevalidationService(env({ REVALIDATE_SECRET: SECRET }));
    expect(await service.send(['articles', 'articles'])).toBe(true);
    // Adresse par défaut : celle du site public.
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://site.test/api/revalidate');
    // Méthode, secret et corps sans doublon.
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${SECRET}`);
    expect(JSON.parse(String(init?.body))).toEqual({ contents: ['articles'] });
  });

  // Adresse interne.
  it('utilise REVALIDATE_URL quand elle est donnée', async () => {
    // Le site accepte.
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    // Adresse vue depuis un conteneur Docker.
    const service = new RevalidationService(
      env({ REVALIDATE_SECRET: SECRET, REVALIDATE_URL: 'http://web:3000/api/revalidate' }),
    );
    await service.send(['reglages']);
    // Adresse appelée.
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://web:3000/api/revalidate');
  });

  // Sans secret.
  it('n’envoie rien quand aucun secret n’est configuré', async () => {
    // Espion.
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    // Envoi sans secret.
    expect(await new RevalidationService(env()).send(['articles'])).toBe(false);
    // Aucun appel.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Refus du site.
  it('renvoie false sans lever d’erreur quand le site refuse', async () => {
    // Le site répond 401 (secret différent).
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    // Résultat.
    const service = new RevalidationService(env({ REVALIDATE_SECRET: SECRET }));
    expect(await service.send(['articles'])).toBe(false);
  });

  // Panne du site.
  it('ne fait jamais échouer l’appelant quand le site est injoignable', async () => {
    // Connexion refusée.
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    // notify() rend la main tout de suite, et wait() finit sans erreur.
    const service = new RevalidationService(env({ REVALIDATE_SECRET: SECRET }));
    service.notify(['articles']);
    await expect(service.wait()).resolves.toBe(false);
  });

  // Validation de la configuration.
  it('refuse un secret trop court au démarrage', () => {
    // Moins de 32 caractères.
    expect(() => env({ REVALIDATE_SECRET: 'court' })).toThrow(/REVALIDATE_SECRET/);
  });
});
