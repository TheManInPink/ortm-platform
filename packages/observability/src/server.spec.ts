// Envoi des erreurs à un faux GlitchTip : on lit exactement ce qui sort du programme.

// Serveur HTTP de test.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
// Fonctions testées.
import {
  clientReportHandler,
  createErrorReporter,
  reportRequestError,
  type ErrorReporter,
} from './server.js';

// Faux serveur, corps reçus, et rapporteur branché dessus.
let server: Server;
let bodies: string[] = [];
let reporter: ErrorReporter;
// Adresse du faux projet.
const dsn = () => `http://cle@127.0.0.1:${(server.address() as AddressInfo).port}/1`;
// Événement du dernier envoi (troisième ligne de l'enveloppe).
const lastEvent = () => JSON.parse((bodies.at(-1) as string).split('\n')[2] as string);

// Démarrage du faux serveur.
beforeAll(async () => {
  server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      bodies.push(body);
      response.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
// Arrêt.
afterAll(() => server.close());
// Rapporteur neuf avant chaque test.
beforeEach(() => {
  bodies = [];
  reporter = createErrorReporter({
    dsn: dsn(),
    service: 'api',
    environment: 'test',
    release: 'abc',
  });
});

// Rapporteur.
describe('createErrorReporter', () => {
  // Sans adresse, ou avec une adresse illisible, tout est éteint.
  it('ne fait rien sans DSN valable', async () => {
    // Le SDK écrit un avertissement pour l'adresse illisible.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const bad of [undefined, '', 'pas une adresse']) {
      const off = createErrorReporter({ dsn: bad, service: 'api' });
      expect(off.enabled).toBe(false);
      expect(off.capture(new Error('x'))).toBeNull();
      expect(await off.flush()).toBe(true);
    }
  });

  // Cas normal.
  it('envoie l’erreur avec son identifiant de requête', async () => {
    const error = Object.assign(new TypeError('Calcul impossible'), { code: 'E_CALCUL' });
    const id = reporter.capture(error, {
      requestId: 'requete-12345678',
      route: '/api/v1/articles/:slug',
      method: 'GET',
      status: 500,
      source: 'http',
    });
    expect(await reporter.flush()).toBe(true);
    const event = lastEvent();
    expect(event.event_id).toBe(id);
    expect(event.environment).toBe('test');
    expect(event.release).toBe('abc');
    expect(event.tags).toEqual({
      service: 'api',
      requestId: 'requete-12345678',
      route: '/api/v1/articles/:slug',
      method: 'GET',
      status: '500',
      source: 'http',
      code: 'E_CALCUL',
    });
    const [value] = event.exception.values;
    expect(value.type).toBe('TypeError');
    expect(value.value).toBe('Calcul impossible');
    // La pile pointe vers ce fichier, sans le dossier personnel.
    const files = value.stacktrace.frames.map((frame: { filename: string }) => frame.filename);
    expect(files.at(-1)).toMatch(/^(packages|src)\/.*server\.spec\.ts$/);
  });

  // La vérification la plus importante : on cherche les données personnelles dans l'envoi brut.
  it('ne laisse sortir aucune donnée personnelle ni secret', async () => {
    const error = Object.assign(
      new Error('Doublon pour awa@ortm.ml depuis 10.1.2.3 (password=Azerty123)'),
      {
        // Champs ajoutés par les bibliothèques : ils ne doivent jamais partir.
        meta: { email: 'awa@ortm.ml' },
        config: { headers: { authorization: 'Bearer secret-du-serveur' } },
        cause: Object.assign(new Error('awa@ortm.ml'), { code: 'ECONNREFUSED' }),
      },
    );
    reporter.capture(error, {
      requestId: 'mauvais identifiant <script>',
      route: '/comptes/0199b1c2-1111-7222-8333-444455556666?courriel=awa@ortm.ml',
      // Étiquette inconnue, glissée par erreur dans le code.
      ...({ email: 'awa@ortm.ml' } as object),
    });
    await reporter.flush();
    const raw = bodies.join('\n');
    for (const secret of [
      'awa',
      '10.1.2.3',
      'Azerty123',
      'secret-du-serveur',
      '0199b1c2',
      'script',
    ])
      expect(raw).not.toContain(secret);
    // Ce qui reste est utile.
    const event = lastEvent();
    expect(event.tags).toEqual({ service: 'api', route: '/comptes/[id]', cause: 'ECONNREFUSED' });
    // Seulement les champs de la liste blanche (« sdk » est ajouté par le client).
    const allowed = ['event_id', 'timestamp', 'platform', 'level', 'environment', 'release'];
    for (const key of Object.keys(event))
      expect([...allowed, 'tags', 'exception', 'sdk']).toContain(key);
  });

  // Une panne ne doit pas noyer GlitchTip.
  it('limite le nombre d’erreurs par minute', async () => {
    const limited = createErrorReporter({ dsn: dsn(), service: 'api', maxPerMinute: 2 });
    const ids = [1, 2, 3].map((n) => limited.capture(new Error(`erreur ${n}`)));
    await limited.flush();
    expect(ids.map(Boolean)).toEqual([true, true, false]);
    expect(bodies).toHaveLength(2);
  });

  // GlitchTip en panne : l'application continue.
  it('survit à un GlitchTip injoignable', async () => {
    const lost = createErrorReporter({ dsn: 'http://cle@127.0.0.1:1/1', service: 'api' });
    expect(lost.capture(new Error('x'))).toBeTruthy();
    await expect(lost.flush(1000)).resolves.toBeTypeOf('boolean');
  });
});

// Erreurs du serveur Next.js.
describe('reportRequestError', () => {
  it('reprend l’identifiant de proxy.ts et celui de l’API', async () => {
    const error = Object.assign(new Error('L’API ne répond pas'), {
      digest: '123456',
      requestId: 'requete-de-l-api',
    });
    await reportRequestError(
      reporter,
      error,
      { method: 'GET', headers: { 'x-request-id': 'requete-du-front', cookie: 'session=abc' } },
      { routePath: '/articles/[slug]', routeType: 'render' },
    );
    expect(lastEvent().tags).toEqual({
      service: 'api',
      requestId: 'requete-du-front',
      apiRequestId: 'requete-de-l-api',
      digest: '123456',
      method: 'GET',
      route: '/articles/[slug]',
      source: 'render',
    });
    expect(bodies.join('')).not.toContain('session=abc');
  });
});

// Route des erreurs du navigateur.
describe('clientReportHandler', () => {
  // Signalement valable.
  const report = {
    name: 'TypeError',
    message: 'x is not a function',
    stack: 'f@https://ortm.ml/_next/static/chunks/a.js:10:20\n@https://ortm.ml/b.js:1:2',
    page: '/articles/un-titre?x=1',
    source: 'navigateur',
    requestId: 'requete-12345678',
  };
  // Requête envoyée par une page du site.
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request('https://ortm.ml/api/erreurs', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  // Cas normal, avec une pile de Firefox.
  it('transmet une erreur du navigateur avec sa pile', async () => {
    const response = await clientReportHandler(() => reporter)(post(report));
    expect(response.status).toBe(204);
    const event = lastEvent();
    expect(event.tags).toEqual({
      service: 'api',
      requestId: 'requete-12345678',
      route: '/articles/un-titre',
      source: 'navigateur',
    });
    expect(event.exception.values[0].type).toBe('TypeError');
    expect(event.exception.values[0].stacktrace.frames.at(-1)).toMatchObject({
      filename: '/_next/static/chunks/a.js',
      function: 'f',
      lineno: 10,
      colno: 20,
    });
  });

  // Refus.
  it('refuse un autre site, un corps trop gros et un corps illisible', async () => {
    const handler = clientReportHandler(() => reporter);
    expect((await handler(post(report, { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
    // Ancien navigateur : l'origine est comparée au domaine.
    const old = new Request('https://ortm.ml/api/erreurs', {
      method: 'POST',
      headers: { origin: 'https://pirate.example', host: 'ortm.ml' },
      body: '{}',
    });
    expect((await handler(old)).status).toBe(403);
    expect((await handler(post('x'.repeat(20_000)))).status).toBe(413);
    expect((await handler(post('pas du JSON'))).status).toBe(400);
    expect((await handler(post({ name: 'x' }))).status).toBe(400);
    expect(bodies).toHaveLength(0);
  });

  // Limite.
  it('limite les signalements par minute', async () => {
    const handler = clientReportHandler(() => reporter, 1);
    expect((await handler(post(report))).status).toBe(204);
    expect((await handler(post(report))).status).toBe(429);
  });
});
