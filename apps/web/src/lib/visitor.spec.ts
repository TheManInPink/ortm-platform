// Tests de la transmission de l'adresse du visiteur à l'API.

// Éléments testés.
import { clientIp, serverHeaders, visitorHeaders } from './visitor';

// Variables d'environnement remises en place après chaque test.
afterEach(() => vi.unstubAllEnvs());

describe('adresse du visiteur', () => {
  // Dernière adresse : celle ajoutée par le proxy le plus proche.
  it('prend la dernière adresse de x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.0.0.1, 203.0.113.9' }))).toBe(
      '203.0.113.9',
    );
    expect(clientIp(new Headers({ 'x-real-ip': '2001:db8::1' }))).toBe('2001:db8::1');
  });

  // Valeur fantaisiste refusée.
  it('refuse une valeur qui n’est pas une adresse IP', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': 'robot<script>' }))).toBeNull();
    expect(clientIp(new Headers())).toBeNull();
  });

  // Secret partagé.
  it('n’envoie l’adresse qu’avec le secret partagé', () => {
    const source = new Headers({ 'x-forwarded-for': '203.0.113.9', 'x-request-id': 'id-1234567' });
    // Sans secret : seulement l'identifiant de corrélation.
    expect(visitorHeaders(source)).toEqual({ 'x-request-id': 'id-1234567' });
    // Avec secret : adresse et secret.
    vi.stubEnv('BFF_SHARED_SECRET', 'secret');
    expect(visitorHeaders(source)).toEqual({
      'x-request-id': 'id-1234567',
      'x-bff-key': 'secret',
      'x-client-ip': '203.0.113.9',
    });
  });

  // Adresse inconnue : l'appel est compté pour le serveur.
  it('envoie le secret seul quand l’adresse du visiteur est inconnue', () => {
    vi.stubEnv('BFF_SHARED_SECRET', 'secret');
    expect(visitorHeaders(new Headers({ 'x-request-id': 'id-1234567' }))).toEqual({
      'x-request-id': 'id-1234567',
      'x-bff-key': 'secret',
    });
  });
});

describe('lectures du serveur', () => {
  // Toujours la même valeur, pour ne pas découper le cache de Next.js.
  it('envoie seulement le secret, sans adresse ni identifiant', () => {
    // Sans secret : rien.
    expect(serverHeaders()).toEqual({});
    // Avec secret : la clé seule.
    vi.stubEnv('BFF_SHARED_SECRET', 'secret');
    expect(serverHeaders()).toEqual({ 'x-bff-key': 'secret' });
  });
});
