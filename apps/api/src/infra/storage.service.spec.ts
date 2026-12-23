// Tests des liens signés : signature locale (vérifiée par l'API) et URL présignée S3.
// Aucun réseau : la présignature S3 se calcule sans appeler le serveur.

// Configuration validée, comme au démarrage de l'API.
import { loadEnv } from '../config/env.js';
// Service testé.
import { StorageService } from './storage.service.js';

// Configuration minimale, en stockage local ou S3.
const env = (extra: Record<string, string> = {}) =>
  loadEnv({
    DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
    JWT_SECRET: 'x'.repeat(40),
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    PUBLIC_API_URL: 'http://api.test',
    ...extra,
  });

// Fichier privé de test.
const FILE = {
  key: 'media/2026/12/abc.pdf',
  fileName: 'contrat été.pdf',
  contentType: 'application/pdf',
};

// Lit les paramètres d'un lien local, comme le ferait la route /files/signed.
function query(url: string) {
  const params = new URL(url).searchParams;
  return {
    key: params.get('key') ?? '',
    name: params.get('name') ?? '',
    type: params.get('type') ?? '',
    expires: Number(params.get('expires')),
    signature: params.get('signature') ?? '',
  };
}

// Horloge rendue après chaque test.
afterEach(() => vi.useRealTimers());

describe('liens signés en stockage local', () => {
  // Service local.
  const storage = new StorageService(env());

  // Aller-retour.
  it('vérifie un lien qu’il a lui-même signé', async () => {
    const { url, expiresAt } = await storage.signedUrl(FILE, 60);
    // Lien vers la route de l'API.
    expect(url.startsWith('http://api.test/api/v1/files/signed?')).toBe(true);
    // Valable une minute.
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(60_000);
    // La vérification rend le fichier.
    expect(storage.verifyLocal(query(url))).toEqual(FILE);
  });

  // Lien modifié.
  it('refuse un lien dont un paramètre a été changé', async () => {
    const signed = query((await storage.signedUrl(FILE, 60)).url);
    // Autre fichier, même signature.
    expect(() => storage.verifyLocal({ ...signed, key: 'media/2026/12/autre.pdf' })).toThrow(
      expect.objectContaining({ status: 403, code: 'SIGNATURE_INVALIDE' }),
    );
    // Durée allongée à la main.
    expect(() => storage.verifyLocal({ ...signed, expires: signed.expires + 3600 })).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });

  // Autre clé : un lien d'une autre installation ne vaut rien ici.
  it('refuse un lien signé avec une autre clé', async () => {
    const other = new StorageService(
      env({ ENCRYPTION_KEY: Buffer.alloc(32, 2).toString('base64') }),
    );
    const signed = query((await other.signedUrl(FILE, 60)).url);
    expect(() => storage.verifyLocal(signed)).toThrow(expect.objectContaining({ status: 403 }));
  });

  // Lien périmé.
  it('refuse un lien expiré avec une réponse 410', async () => {
    const signed = query((await storage.signedUrl(FILE, 60)).url);
    // Deux minutes plus tard.
    vi.useFakeTimers({ now: Date.now() + 120_000 });
    expect(() => storage.verifyLocal(signed)).toThrow(
      expect.objectContaining({ status: 410, code: 'LIEN_EXPIRE' }),
    );
  });
});

describe('URL présignées S3', () => {
  // Service S3 (Garage ou R2), sans aucun appel réseau.
  const storage = new StorageService(
    env({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'http://garage.test:3900',
      S3_REGION: 'garage',
      S3_BUCKET: 'ortm-medias',
      S3_ACCESS_KEY_ID: 'GKtest',
      S3_SECRET_ACCESS_KEY: 'secret-de-test',
    }),
  );

  it('signe un lien direct vers le stockage, en pièce jointe et à durée limitée', async () => {
    const { url } = await storage.signedUrl(FILE, 120);
    const parsed = new URL(url);
    // Adresse de type « chemin » (bucket dans le chemin), indispensable pour Garage.
    expect(`${parsed.origin}${parsed.pathname}`).toBe(
      'http://garage.test:3900/ortm-medias/media/2026/12/abc.pdf',
    );
    // Signature AWS v4 et durée.
    expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('120');
    // Le navigateur téléchargera le fichier sous son vrai nom.
    expect(parsed.searchParams.get('response-content-disposition')).toContain('attachment');
    expect(parsed.searchParams.get('response-content-disposition')).toContain(
      "UTF-8''contrat%20%C3%A9t%C3%A9.pdf",
    );
    // La route locale n'accepte rien en mode S3.
    expect(() => storage.verifyLocal(query(`http://x.test/?${parsed.searchParams}`))).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });
});
