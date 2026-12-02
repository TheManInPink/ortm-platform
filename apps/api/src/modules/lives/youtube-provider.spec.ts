// Tests de l'adaptateur YouTube avec un client HTTP simulé : aucun appel réseau.

// Classe testée.
import { YouTubeLiveProvider } from './youtube-provider.js';

// Identifiants factices.
const CREDENTIALS = { clientId: 'client', clientSecret: 'secret', refreshToken: 'jeton' };

// Construit un fournisseur dont les réponses HTTP sont programmées par chemin.
function build(routes: Record<string, { status?: number; body?: unknown }>) {
  // Appels reçus.
  const calls: { method: string; url: URL; body: unknown }[] = [];
  // Client simulé.
  const http = (async (input: string, init: RequestInit = {}) => {
    // Adresse appelée.
    const url = new URL(input);
    // Mémorise l'appel.
    calls.push({ method: init.method ?? 'GET', url, body: init.body });
    // Réponse programmée pour la fin du chemin.
    const key = Object.keys(routes).find((suffix) => url.pathname.endsWith(suffix));
    // Route imprévue : le test doit échouer clairement.
    if (!key) throw new Error(`Appel imprévu : ${url.pathname}`);
    // Réponse.
    const { status = 200, body = {} } = routes[key] ?? {};
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  // Fournisseur et appels.
  return { provider: new YouTubeLiveProvider(CREDENTIALS, http), calls };
}

// Réponse d'authentification.
const TOKEN = { '/token': { body: { access_token: 'acces', expires_in: 3600 } } };

// Création.
describe('création', () => {
  // Réglages indispensables au replay.
  it('active l’enregistrement et l’intégration, puis relie le flux', async () => {
    // Réponses.
    const { provider, calls } = build({
      ...TOKEN,
      '/liveBroadcasts/bind': {},
      '/liveBroadcasts': { body: { id: 'video123456' } },
      '/liveStreams': { body: { id: 'flux1' } },
    });
    // Appel HTTP.
    const ref = await provider.create({
      title: 'Titre',
      description: '',
      scheduledStartAt: new Date('2026-12-01T20:00:00Z'),
    });
    // Références.
    expect(ref).toEqual({ externalId: 'video123456', streamId: 'flux1' });
    // Corps du direct.
    const broadcast = JSON.parse(
      String(calls.find((call) => call.url.pathname.endsWith('/liveBroadcasts'))?.body),
    );
    // Sans ces réglages, le replay serait perdu ou illisible sur le site.
    expect(broadcast.contentDetails).toMatchObject({
      recordFromStart: true,
      enableEmbed: true,
      enableAutoStop: false,
    });
    expect(broadcast.status.privacyStatus).toBe('public');
    // Liaison du flux.
    const bind = calls.find((call) => call.url.pathname.endsWith('/bind'));
    expect(bind?.url.searchParams.get('streamId')).toBe('flux1');
  });

  // Jeton mémorisé.
  it('réutilise le jeton d’accès entre deux appels', async () => {
    // Réponses.
    const { provider, calls } = build({ ...TOKEN, '/liveBroadcasts/transition': {} });
    // Deux appels.
    await provider.test('video123456');
    await provider.start('video123456');
    // Un seul échange de jeton.
    expect(calls.filter((call) => call.url.pathname === '/token')).toHaveLength(1);
  });
});

// État.
describe('état', () => {
  // Lit l'état à partir de réponses partielles.
  const read = (broadcasts: object, videos: object) =>
    build({
      ...TOKEN,
      '/liveBroadcasts': { body: broadcasts },
      '/videos': { body: videos },
    }).provider.state('video123456');

  // Archive prête.
  it('déclare le replay prêt seulement si la vidéo est traitée, visible et intégrable', async () => {
    // Direct terminé.
    const complete = { items: [{ status: { lifeCycleStatus: 'complete' } }] };
    // Combinaisons [traitement, visibilité, intégrable, attendu].
    const cases: [string, string, boolean, boolean][] = [
      ['processed', 'public', true, true],
      ['processed', 'unlisted', true, true],
      ['uploaded', 'public', true, false],
      ['processed', 'private', true, false],
      ['processed', 'public', false, false],
    ];
    // On vérifie.
    for (const [uploadStatus, privacyStatus, embeddable, expected] of cases) {
      // Constat.
      const state = await read(complete, {
        items: [{ status: { uploadStatus, privacyStatus, embeddable } }],
      });
      expect(state).toMatchObject({ phase: 'termine', replayReady: expected });
    }
  });

  // On supprime.
  it('signale une vidéo supprimée', async () => {
    // Aucun élément.
    expect(await read({}, {})).toMatchObject({ phase: 'absent', replayReady: false });
  });
});

// Les erreurs qu’on peut renvoyer.
describe('erreurs', () => {
  // Erreur YouTube.
  const failure = (reason: string) => ({
    ...TOKEN,
    '/liveBroadcasts/transition': { status: 403, body: { error: { errors: [{ reason }] } } },
  });

  // Traductions.
  it('traduit les refus en messages utiles à la régie', async () => {
    // Motif YouTube → code de l'API.
    const expected = {
      errorStreamInactive: 'FLUX_ABSENT',
      invalidTransition: 'YOUTUBE_TRANSITION',
      quotaExceeded: 'YOUTUBE_QUOTA',
      forbidden: 'YOUTUBE_REFUS',
    };
    // Chaque motif.
    for (const [reason, code] of Object.entries(expected))
      await expect(build(failure(reason)).provider.start('v')).rejects.toMatchObject({ code });
  });

  // Secret protégé.
  it('ne divulgue pas les secrets quand l’autorisation est refusée', async () => {
    // On refuse.
    const { provider } = build({
      '/token': { status: 400, body: { error: 'invalid_grant', hint: 'secret' } },
    });
    // Message neutre.
    const error = await provider.test('v').catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'YOUTUBE_AUTORISATION', status: 502 });
    expect(String((error as Error).message)).not.toMatch(/secret|jeton/);
  });

  // Réseau.
  it('signale une coupure réseau', async () => {
    // Client en échec.
    const provider = new YouTubeLiveProvider(CREDENTIALS, (() =>
      Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch);
    // Code attendu.
    await expect(provider.test('v')).rejects.toMatchObject({ code: 'YOUTUBE_INJOIGNABLE' });
  });
});
