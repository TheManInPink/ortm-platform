// Supervision : erreurs, traces et métriques. On regarde ce qui sort vraiment de l'API : un faux
// GlitchTip reçoit les erreurs, et OpenTelemetry garde ses traces et ses mesures en mémoire.

// Faux GlitchTip.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
// Outils de test d'OpenTelemetry : rien ne part sur le réseau.
import {
  AggregationTemporality,
  InMemoryMetricExporter,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace';
// Services testés.
import { ErrorReporterService } from '../src/infra/error-reporter.service.js';
import { QueueService } from '../src/infra/queue.service.js';
import { ArticlesService } from '../src/modules/articles/articles.service.js';
import { JobsService } from '../src/modules/jobs/jobs.module.js';
import { SiteService } from '../src/modules/site/site.service.js';
import { startTelemetry } from '../src/telemetry/telemetry.js';
// Outils communs.
import { Harness } from './harness.js';

// Secret du serveur du site.
const BFF = 'secret-du-site-de-test-0123456789abcdef';
// Donnée personnelle glissée dans les requêtes : elle ne doit sortir nulle part.
const EMAIL = 'awa.traore@ortm.test';

// Environnement, faux GlitchTip et événements reçus.
let h: Harness;
let glitchtip: Server;
const received: string[] = [];
// Traces et métriques gardées en mémoire.
const spans = new InMemorySpanExporter();
const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 3_600_000 });

// Événements reçus par le faux GlitchTip (troisième ligne de chaque enveloppe).
async function events() {
  // Fin des envois.
  await h.app.get(ErrorReporterService).flush();
  return received.map((body) => JSON.parse(body.split('\n')[2] as string));
}
// Mesures d'une métrique : étiquettes et valeur de chaque série.
async function series(name: string) {
  // Relevé immédiat.
  await reader.forceFlush();
  const metrics = exporter
    .getMetrics()
    .at(-1)
    ?.scopeMetrics.flatMap((scope) => scope.metrics);
  return (metrics?.find((metric) => metric.descriptor.name === name)?.dataPoints ?? []) as {
    attributes: Record<string, unknown>;
    value: unknown;
  }[];
}

// Démarrage : faux GlitchTip, OpenTelemetry, puis l'API (dans cet ordre, comme dans main.ts).
beforeAll(async () => {
  glitchtip = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      received.push(body);
      response.end('{}');
    });
  });
  await new Promise<void>((resolve) => glitchtip.listen(0, '127.0.0.1', resolve));
  const { port } = glitchtip.address() as AddressInfo;
  // Adresse fictive : les deux sorties sont remplacées par des versions en mémoire.
  await startTelemetry(
    { OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1', APP_ENV: 'test', RELEASE: 'essai' },
    { spanProcessors: [new SimpleSpanProcessor({ exporter: spans })], metricReaders: [reader] },
  );
  h = await Harness.start({
    SENTRY_DSN: `http://cle@127.0.0.1:${port}/1`,
    RELEASE: 'essai',
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:1',
    BFF_SHARED_SECRET: BFF,
    JOBS_ENABLED: 'true',
    QUEUE_WORKERS_ENABLED: 'true',
    QUEUE_POLL_SECONDS: '3600',
  });
});
// Arrêt (l'API arrête elle-même OpenTelemetry).
afterAll(async () => {
  await h?.stop();
  await new Promise((resolve) => glitchtip?.close(resolve));
});
// Tout est vide avant chaque test.
beforeEach(async () => {
  vi.restoreAllMocks();
  await h.reset();
  await events();
  received.length = 0;
  spans.reset();
});

// Erreurs.
describe('suivi des erreurs', () => {
  // Une vraie erreur PostgreSQL, dont le message recopie la valeur saisie.
  it('signale une erreur interne avec l’identifiant de la requête, sans donnée personnelle', async () => {
    vi.spyOn(h.app.get(SiteService), 'home').mockImplementation(
      () => h.prisma.client.$queryRaw`SELECT ${EMAIL}::text::uuid` as never,
    );
    const response = await h.http
      .get(`/api/v1/home?courriel=${EMAIL}`)
      .set('x-request-id', 'requete-du-test-1')
      .set('user-agent', 'Navigateur-de-Awa')
      .expect(500);
    // La personne reçoit l'identifiant, sans détail technique.
    expect(response.body.requestId).toBe('requete-du-test-1');
    const [event, ...others] = await events();
    expect(others).toHaveLength(0);
    // Le même identifiant est sur l'erreur et sur la trace.
    expect(event.tags).toMatchObject({
      service: 'api',
      requestId: 'requete-du-test-1',
      source: 'http',
      method: 'GET',
      route: '/api/v1/home',
      status: '500',
    });
    const root = spans.getFinishedSpans().find((span) => span.name === 'GET /api/v1/home');
    expect(root?.attributes['ortm.request_id']).toBe('requete-du-test-1');
    expect(event.tags.traceId).toBe(root?.spanContext().traceId);
    expect(event.release).toBe('essai');
    // Ni l'erreur ni les traces ne contiennent le courriel, le navigateur ou l'adresse IP.
    const traces = JSON.stringify(
      spans.getFinishedSpans().map(({ name, attributes, events, status }) => ({
        name,
        attributes,
        events,
        status,
      })),
    );
    for (const secret of [EMAIL, 'awa', 'Navigateur-de-Awa', '127.0.0.1']) {
      expect(received.join('\n')).not.toContain(secret);
      expect(traces).not.toContain(secret);
    }
    // La requête SQL est bien tracée, avec son paramètre masqué.
    expect(traces).toContain('$1');
  });

  // GraphQL passe par le même filtre.
  it('signale aussi une erreur GraphQL', async () => {
    vi.spyOn(h.app.get(SiteService), 'home').mockRejectedValue(new Error('panne simulée'));
    const { body } = await h.http
      .post('/graphql')
      .send({ query: '{ home { ticker { id } } }' })
      .expect(200);
    const [event] = await events();
    expect(event.tags).toMatchObject({ source: 'graphql', route: '/graphql' });
    expect(event.tags.requestId).toBe(body.errors[0].extensions.requestId);
  });

  // Une erreur du visiteur n'est pas une panne.
  it('ne signale ni une page introuvable ni une requête invalide', async () => {
    await h.http.get('/api/v1/articles/absent').expect(404);
    await h.http.get('/api/v1/articles?pageSize=abc').expect(400);
    expect(await events()).toHaveLength(0);
  });

  // Tâches planifiées.
  it('signale l’échec d’une tâche planifiée, avec son propre identifiant', async () => {
    vi.spyOn(h.app.get(ArticlesService), 'publishDue').mockRejectedValue(new Error('base coupée'));
    await h.app.get(JobsService).everyMinute();
    const [event] = await events();
    expect(event.tags).toMatchObject({ source: 'tache', job: 'publication' });
    expect(event.tags.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(event.exception.values[0].value).toBe('base coupée');
  });
});

// Traces et métriques.
describe('OpenTelemetry', () => {
  // Durée des requêtes, par modèle de route.
  it('mesure les requêtes par route, sans les sondes de santé', async () => {
    await h.http.get('/api/v1/articles/absent').expect(404);
    await h.http.get('/api/v1/health/ready').expect(200);
    await h.http.get('/nimporte/quoi').expect(404);
    const names = spans.getFinishedSpans().map((span) => span.name);
    expect(names).toContain('GET /api/v1/articles/:slug');
    expect(names).toContain('GET inconnue');
    // La sonde ne laisse aucune trace, même pas sa requête SQL.
    expect(JSON.stringify(spans.getFinishedSpans().map((s) => s.attributes))).not.toContain(
      'SELECT 1',
    );
    const routes = (await series('http.server.request.duration')).map(
      (point) => point.attributes['http.route'],
    );
    expect(routes).toContain('/api/v1/articles/:slug');
    expect(routes.join()).not.toContain('health');
  });

  // File de tâches.
  it('relève le nombre de tâches de la file', async () => {
    await h.app.get(QueueService).send('media-analyse', { mediaId: 'essai' });
    const points = await series('ortm.queue.jobs');
    const queued = points.find(
      ({ attributes }) =>
        attributes['ortm.queue.name'] === 'media-analyse' &&
        attributes['ortm.queue.state'] === 'queued',
    );
    expect(queued?.value).toBe(1);
  });
});

// Mesures de vitesse du site.
describe('POST /api/v1/web-vitals', () => {
  // Lot envoyé par le site.
  const lot = {
    page: 'article',
    metrics: [
      { name: 'LCP', value: 1830.5 },
      { name: 'CLS', value: 0.04 },
    ],
  };

  // Cas normal.
  it('range les mesures dans les histogrammes, par type de page', async () => {
    await h.http.post('/api/v1/web-vitals').set('x-bff-key', BFF).send(lot).expect(204);
    const durations = await series('ortm.web_vitals.duration');
    expect(durations.map((point) => point.attributes)).toEqual([
      { 'web_vital.name': 'LCP', 'web_vital.page': 'article' },
    ]);
    expect(durations[0]?.value).toMatchObject({ count: 1, sum: 1830.5 });
    const shifts = await series('ortm.web_vitals.layout_shift');
    expect(shifts[0]?.value).toMatchObject({ count: 1, sum: 0.04 });
  });

  // Seul le serveur du site peut envoyer des mesures.
  it('refuse un appel sans le secret, ou fait au nom d’un visiteur', async () => {
    await h.http.post('/api/v1/web-vitals').send(lot).expect(403);
    await h.http.post('/api/v1/web-vitals').set('x-bff-key', 'faux').send(lot).expect(403);
    await h.http
      .post('/api/v1/web-vitals')
      .set({ 'x-bff-key': BFF, 'x-client-ip': '10.0.0.1' })
      .send(lot)
      .expect(403);
  });

  // Forme stricte.
  it('refuse une page inconnue, une mesure inconnue et tout champ en plus', async () => {
    for (const bad of [
      { ...lot, page: '/articles/un-titre' },
      { ...lot, metrics: [] },
      { ...lot, metrics: [{ name: 'FID', value: 1 }] },
      { ...lot, metrics: [{ name: 'LCP', value: -1 }] },
      { ...lot, courriel: EMAIL },
    ])
      await h.http.post('/api/v1/web-vitals').set('x-bff-key', BFF).send(bad).expect(400);
  });
});
