// Étape 7 : images préparées, antivirus par la file de tâches, liens signés, lettre
// d'information envoyée par paquets avec reprises, suivi de la file et import de l'ancien site.
// La file est active dans ce fichier (QUEUE_WORKERS_ENABLED) et l'antivirus est un faux démon
// clamd local : drain() traite tout de suite les tâches prêtes.

// Serveur HTTP local, qui joue l'ancien site pour les illustrations.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
// Bibliothèque d'images, pour fabriquer des photos de test.
import sharp from 'sharp';
// Services utilisés directement par l'import.
import { LegacyImportService, type JournalEntry } from '../src/import/legacy-import.service.js';
import { AuditService } from '../src/infra/audit.service.js';
import { RevalidationService } from '../src/infra/revalidation.service.js';
import { MediaService } from '../src/modules/media/media.service.js';
import { SiteService } from '../src/modules/site/site.service.js';
// Faux démon ClamAV.
import { FAKE_VIRUS_MARKER, startFakeClamd, type FakeClamd } from './fake-clamd.js';
// Outils de test.
import { Harness, type TestUser } from './harness.js';

// Environnement, faux antivirus et comptes.
let h: Harness;
let clamd: FakeClamd;
let admin: TestUser, journalist: TestUser, editor: TestUser;

// Démarrage : faux démon, puis application avec la file et l'antivirus actifs.
beforeAll(async () => {
  clamd = await startFakeClamd();
  h = await Harness.start({
    QUEUE_WORKERS_ENABLED: 'true',
    // Pas de lecture périodique : seules les tâches passées à drain() sont traitées, au moment
    // choisi par le test.
    QUEUE_POLL_SECONDS: '3600',
    ANTIVIRUS_DRIVER: 'clamav',
    CLAMAV_HOST: '127.0.0.1',
    CLAMAV_PORT: String(clamd.port),
    CLAMAV_TIMEOUT_MS: '2000',
  });
});
// Arrêt.
afterAll(async () => {
  await h?.stop();
  await clamd?.close();
});
// Données propres et démon en marche.
beforeEach(async () => {
  await h.reset();
  clamd.broken = false;
  admin = await h.user('ADMIN');
  editor = await h.user('EDITEUR');
  journalist = await h.user('JOURNALISTE');
});

// Document PDF minimal.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
// PDF qui contient le texte reconnu comme virus par le faux démon.
const INFECTED = Buffer.from(`%PDF-1.4\n% ${FAKE_VIRUS_MARKER}\n%%EOF`);

// Photo JPEG avec une position GPS dans l'EXIF.
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#a0522d' } })
    .jpeg()
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 39/1 0/1' } })
    .toBuffer();

// Téléverse un fichier.
const upload = (user: TestUser, file: Buffer, name: string, fields: Record<string, string> = {}) =>
  Object.entries(fields).reduce(
    (call, [key, value]) => call.field(key, value),
    h.as(user).post('/api/v1/admin/media').attach('file', file, name),
  );

// État d'analyse d'un média, lu en base.
const scanOf = async (id: string) =>
  (await h.prisma.client.mediaAsset.findUniqueOrThrow({ where: { id } })).scanStatus;

// Tarif publié avec un fichier.
const publishTariff = (mediaId: string) =>
  h
    .as(admin)
    .post('/api/v1/admin/documents')
    .send({ type: 'TARIF', title: 'Tarifs 2027', year: 2027, mediaId, status: 'PUBLIE' });

describe('images', () => {
  it('réduit une grande photo et efface sa position GPS', async () => {
    // Téléversement d'une photo de 3000 × 1500 pixels.
    const { body } = await upload(journalist, await photo(3000, 1500), 'reportage.jpg', {
      altText: 'Marché de Kayes',
    }).expect(201);
    // Taille réduite, et une image n'attend pas l'antivirus (elle est réencodée).
    expect(body).toMatchObject({ width: 2048, height: 1024, scanStatus: 'NON_ANALYSE' });
    // Le fichier servi n'a plus d'EXIF.
    const read = await h.http.get(`/api/v1/media/${body.id}/content`).buffer(true).expect(200);
    const meta = await sharp(read.body as Buffer).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(2048);
  });
});

describe('antivirus et publication', () => {
  it('bloque un document tant que l’analyse n’est pas faite, puis le publie', async () => {
    // Téléversement : analyse en attente.
    const { body: file } = await upload(admin, PDF, 'tarifs.pdf').expect(201);
    expect(file.scanStatus).toBe('EN_ATTENTE');
    // Publication refusée pour l'instant, lien signé aussi.
    expect((await publishTariff(file.id).expect(409)).body.code).toBe('ANALYSE_EN_COURS');
    await h.as(admin).get(`/api/v1/admin/media/${file.id}/signed-url`).expect(409);
    // La file traite l'analyse : fichier sain.
    expect(await h.queue.drain()).toBeGreaterThan(0);
    expect(await scanOf(file.id)).toBe('SAIN');
    expect(clamd.received.some((content) => content.equals(PDF))).toBe(true);
    // Publication acceptée, téléchargement possible.
    const { body: doc } = await publishTariff(file.id).expect(201);
    await h.http.get(`/api/v1/documents/${doc.id}/download`).expect(200);
  });

  it('retire un fichier infecté et le note dans l’audit', async () => {
    // Téléversement puis analyse.
    const { body: file } = await upload(admin, INFECTED, 'piege.pdf').expect(201);
    await h.queue.drain();
    // Fichier infecté, retiré.
    const row = await h.prisma.client.mediaAsset.findUniqueOrThrow({ where: { id: file.id } });
    expect(row).toMatchObject({ scanStatus: 'INFECTE', scanSignature: 'Eicar-Test-Signature' });
    expect(row.deletedAt).not.toBeNull();
    // Il ne peut plus être publié.
    expect((await publishTariff(file.id).expect(400)).body.code).toBe('MEDIA_INVALIDE');
    // L'audit garde la trace, au nom de la tâche automatique.
    const audit = await h.prisma.client.auditLog.findFirstOrThrow({
      where: { action: 'media.infecte', entityId: file.id },
    });
    expect(audit.actorId).toBeNull();
  });

  it('réessaie l’analyse quand l’antivirus est en panne', async () => {
    // Démon en panne pendant le premier essai.
    clamd.broken = true;
    const { body: file } = await upload(admin, PDF, 'rapport.pdf').expect(201);
    await h.queue.drain();
    // Toujours en attente : la tâche a échoué et attend un nouvel essai.
    expect(await scanOf(file.id)).toBe('EN_ATTENTE');
    const jobs = await h.as(admin).get('/api/v1/admin/jobs').expect(200);
    expect(jobs.body.queues).toContainEqual(
      expect.objectContaining({ name: 'media-analyse', queued: 1, failed: 0 }),
    );
    // Démon réparé, nouvel essai avancé : fichier sain.
    clamd.broken = false;
    await h.hurryRetries();
    await h.queue.drain();
    expect(await scanOf(file.id)).toBe('SAIN');
  });
});

describe('liens signés', () => {
  it('donne un lien temporaire au propriétaire, et à lui seul', async () => {
    // Fichier privé du journaliste, analysé.
    const { body: file } = await upload(journalist, PDF, 'notes été.pdf', {
      visibility: 'PRIVE',
    }).expect(201);
    await h.queue.drain();
    // Lien signé.
    const { body } = await h
      .as(journalist)
      .get(`/api/v1/admin/media/${file.id}/signed-url`)
      .expect(200);
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    // Le lien s'ouvre sans compte, en pièce jointe, avec le contenu d'origine.
    const link = new URL(body.url);
    const read = await h.http.get(`${link.pathname}${link.search}`).buffer(true).expect(200);
    expect(read.headers['content-disposition']).toContain('attachment');
    expect(read.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.compare(read.body as Buffer, PDF)).toBe(0);
    // Un lien modifié est refusé.
    link.searchParams.set('key', 'media/autre.pdf');
    await h.http.get(`${link.pathname}${link.search}`).expect(403);
    // Un autre rédacteur sans media:manage n'obtient pas de lien.
    await h.as(editor).get(`/api/v1/admin/media/${file.id}/signed-url`).expect(403);
    // L'administrateur (media:manage) en obtient un.
    await h.as(admin).get(`/api/v1/admin/media/${file.id}/signed-url`).expect(200);
  });
});

// Ajoute des abonnés confirmés directement en base.
async function subscribers(emails: string[]): Promise<void> {
  for (const [index, email] of emails.entries())
    await h.prisma.client.newsletterSubscriber.create({
      data: {
        email,
        status: 'CONFIRME',
        // Empreinte d'un ancien jeton tiré au hasard : l'envoi la remplacera.
        unsubscribeHash: `ancienne-empreinte-${index}`,
        consentAt: new Date(),
        confirmedAt: new Date(),
      },
    });
}

// Courriels d'un numéro dans la boîte d'envoi simulée.
const issueMails = (subject: string) => h.mail.outbox.filter((mail) => mail.subject === subject);

describe('lettre d’information', () => {
  it('envoie un numéro par la file, reprend les échecs et permet de relancer à la main', async () => {
    // Trois abonnés confirmés, dont un dont le serveur de courriel refuse l'adresse.
    await subscribers(['awa@exemple.ml', 'issa@exemple.ml', 'panne@exemple.ml']);
    h.mail.refused.add('panne@exemple.ml');
    // Le back-office annonce trois destinataires avant l'envoi.
    expect((await h.as(admin).get('/api/v1/admin/newsletter/audience').expect(200)).body).toEqual({
      confirmed: 3,
    });
    // Un journaliste n'envoie pas de lettre.
    const issue = { subject: 'La semaine de l’ORTM', body: 'Bonjour,\n\nVoici nos programmes.' };
    await h.as(journalist).post('/api/v1/admin/newsletter/issues').send(issue).expect(403);
    // L'administrateur l'envoie : réponse immédiate, l'envoi suit.
    const { body: created } = await h
      .as(admin)
      .post('/api/v1/admin/newsletter/issues')
      .send(issue)
      .expect(202);
    expect(created.status).toBe('PREPARATION');
    // Préparation puis envoi des paquets.
    await h.queue.drain();
    await h.queue.drain();
    // Deux courriels partis, un en attente d'un nouvel essai.
    const url = `/api/v1/admin/newsletter/issues/${created.id}`;
    expect((await h.as(admin).get(url).expect(200)).body).toMatchObject({
      recipientCount: 3,
      sent: 2,
      pending: 1,
      failed: 0,
      status: 'EN_COURS',
    });
    // Chaque courriel a son lien de désinscription et l'en-tête de désinscription en un clic.
    const [first] = issueMails(issue.subject);
    expect(first?.text).toContain('/newsletter/desinscription#token=');
    expect(first?.headers?.['List-Unsubscribe']).toMatch(/^<http.+\/newsletter\/one-click\?token=/);
    expect(first?.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    // Tous les essais échouent (6 au total) : échec définitif, sans l'adresse dans le message.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await h.hurryRetries();
      await h.queue.drain();
    }
    const failed = (await h.as(admin).get(url).expect(200)).body;
    expect(failed).toMatchObject({ sent: 2, pending: 0, failed: 1, status: 'TERMINE_AVEC_ECHECS' });
    const delivery = await h.prisma.client.newsletterDelivery.findFirstOrThrow({
      where: { issueId: created.id, status: 'ECHEC' },
    });
    expect(delivery.attempts).toBe(6);
    expect(delivery.lastError).not.toContain('panne@exemple.ml');
    // Les deux premiers abonnés n'ont reçu le numéro qu'une fois.
    expect(issueMails(issue.subject)).toHaveLength(2);
    // Le suivi de la file montre la tâche abandonnée.
    const { body: jobs } = await h.as(admin).get('/api/v1/admin/jobs').expect(200);
    const job = jobs.failures.find((item: { queue: string }) => item.queue === 'lettre-envoi');
    expect(job).toMatchObject({
      attempts: 6,
      error: expect.stringContaining('1 envoi(s) en échec'),
    });
    // Adresse réparée, relance à la main : le dernier courriel part.
    h.mail.refused.clear();
    await h.as(admin).post(`/api/v1/admin/jobs/lettre-envoi/${job.id}/retry`).expect(204);
    // Une tâche qui n'est plus en échec ne se relance pas deux fois.
    await h.as(admin).post(`/api/v1/admin/jobs/lettre-envoi/${job.id}/retry`).expect(409);
    await h.queue.drain();
    expect((await h.as(admin).get(url).expect(200)).body).toMatchObject({
      sent: 3,
      failed: 0,
      status: 'TERMINE',
    });
    expect(issueMails(issue.subject)).toHaveLength(3);
    // La liste des numéros et l'audit.
    const list = await h.as(admin).get('/api/v1/admin/newsletter/issues').expect(200);
    expect(list.body.items[0]).toMatchObject({ id: created.id, sent: 3 });
    expect(await h.prisma.client.auditLog.count({ where: { action: 'lettre.envoyer' } })).toBe(1);
  });

  it('désinscrit en un clic depuis la messagerie, avec le même jeton que l’inscription', async () => {
    // Inscription et confirmation par le site.
    const email = 'fanta@exemple.ml';
    await h.http.post('/api/v1/newsletter/subscribe').send({ email, consent: true }).expect(202);
    const [confirm, unsubscribe] = [
      ...(h.mail.outbox[0]?.text ?? '').matchAll(/#token=([\w-]+)/g),
    ].map((match) => match[1]);
    await h.http.post('/api/v1/newsletter/confirm').send({ token: confirm }).expect(204);
    // Un numéro.
    await h
      .as(admin)
      .post('/api/v1/admin/newsletter/issues')
      .send({ subject: 'Numéro 1', body: 'Texte' })
      .expect(202);
    await h.queue.drain();
    await h.queue.drain();
    // Le lien du numéro porte le même jeton que celui du courriel d'inscription.
    const [mail] = issueMails('Numéro 1');
    const header = /<(.+)>/.exec(mail?.headers?.['List-Unsubscribe'] ?? '')?.[1] ?? '';
    const oneClick = new URL(header);
    expect(oneClick.searchParams.get('token')).toBe(unsubscribe);
    // Un simple GET (aperçu du lien) ne désinscrit personne.
    await h.http.get(`${oneClick.pathname}${oneClick.search}`).expect(404);
    // Le POST de la messagerie désinscrit.
    await h.http
      .post(`${oneClick.pathname}${oneClick.search}`)
      .type('form')
      .send('List-Unsubscribe=One-Click')
      .expect(204);
    const row = await h.prisma.client.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
    expect(row.status).toBe('DESINSCRIT');
    // Un jeton inventé reçoit la même réponse (on ne révèle pas quelles adresses sont inscrites).
    await h.http.post('/api/v1/newsletter/one-click?token=jeton-invente-0123456789').expect(204);
  });

  it('termine tout de suite un numéro sans abonné', async () => {
    const { body } = await h
      .as(admin)
      .post('/api/v1/admin/newsletter/issues')
      .send({ subject: 'Personne', body: 'x' })
      .expect(202);
    await h.queue.drain();
    const issue = await h.as(admin).get(`/api/v1/admin/newsletter/issues/${body.id}`).expect(200);
    expect(issue.body).toMatchObject({ recipientCount: 0, status: 'TERMINE' });
    expect(issue.body.completedAt).not.toBeNull();
  });
});

describe('suivi de la file', () => {
  it('est réservé à jobs:manage et refuse une tâche inconnue', async () => {
    // Sans la permission.
    await h.as(editor).get('/api/v1/admin/jobs').expect(403);
    // Avec : les trois files, même vides.
    const { body } = await h.as(admin).get('/api/v1/admin/jobs').expect(200);
    expect(body.queues.map((queue: { name: string }) => queue.name)).toEqual([
      'media-analyse',
      'lettre-preparation',
      'lettre-envoi',
    ]);
    // File inconnue : 400 ; tâche inconnue : 409.
    const id = '01890000-0000-7000-8000-000000000000';
    await h.as(admin).post(`/api/v1/admin/jobs/autre-file/${id}/retry`).expect(400);
    await h.as(admin).post(`/api/v1/admin/jobs/lettre-envoi/${id}/retry`).expect(409);
  });
});

describe('import de l’ancien site', () => {
  // Faux ancien site qui sert une photo.
  let oldSite: Server;
  let origin = '';
  beforeAll(async () => {
    const image = await photo(2400, 1200);
    oldSite = createServer((request, response) => {
      // Une seule photo ; le reste n'existe pas.
      if (request.url === '/uploads/photo.jpg') {
        response.writeHead(200, { 'content-type': 'image/jpeg' });
        response.end(image);
      } else {
        response.writeHead(404);
        response.end();
      }
    });
    await new Promise<void>((resolve) => oldSite.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(oldSite.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => oldSite.close(() => resolve())));

  // Export de test.
  const source = () => ({
    articles: [
      {
        url: 'https://www.ortm.ml/2024/05/12/fete-du-fleuve/',
        title: 'Fête du fleuve à Ségou',
        publishedAt: '2024-05-12T10:00:00Z',
        html: '<p>Le fleuve <script>alert(1)</script>en fête.</p>',
        categories: ['Culture', 'Rubrique disparue'],
        image: { url: `${origin}/uploads/photo.jpg`, alt: 'Pirogues' },
      },
      {
        url: '/2023/01/02/photo-manquante/',
        title: 'Photo manquante',
        publishedAt: '2023-01-02T08:00:00Z',
        html: '<p>Texte</p>',
        image: { url: `${origin}/uploads/absente.jpg` },
      },
      { url: '/articles/deja-une-page', title: 'Refusé', publishedAt: '2023-01-02T08:00:00Z' },
      { url: '/sans-titre', publishedAt: '2023-01-02T08:00:00Z' },
    ],
    redirects: [{ from: '/category/culture/', to: '/categories/culture' }],
  });

  // Service d'import, construit avec les services de l'application.
  const importer = () =>
    new LegacyImportService(
      h.prisma,
      h.app.get(AuditService),
      h.app.get(MediaService),
      h.app.get(SiteService),
      h.app.get(RevalidationService),
    );

  // Lance un passage et garde ce qu'il affiche et note.
  async function run(dryRun: boolean) {
    const journal: JournalEntry[] = [];
    const lines: string[] = [];
    const report = await importer().run(source(), {
      dryRun,
      authorId: dryRun ? null : admin.id,
      imageHosts: ['127.0.0.1'],
      withImages: true,
      limit: null,
      log: (line) => lines.push(line),
      journal: (entry) => journal.push(entry),
    });
    return { report, journal, lines };
  }

  it('affiche le plan en --dry-run sans rien écrire', async () => {
    const { report, journal, lines } = await run(true);
    // Deux articles à créer, deux en erreur, et trois redirections.
    expect(report.articles).toEqual({ created: 2, skipped: 0, failed: 2 });
    expect(report.redirects.created).toBe(3);
    expect(lines.join('\n')).toContain('/2024/05/12/fete-du-fleuve/ → /articles/fete-du-fleuve');
    // Les erreurs et la rubrique inconnue sont dans le journal.
    expect(journal.filter((entry) => entry.niveau === 'erreur')).toHaveLength(2);
    expect(journal).toContainEqual(
      expect.objectContaining({
        niveau: 'avertissement',
        message: 'Rubrique inconnue : Rubrique disparue',
      }),
    );
    // Rien en base.
    expect(await h.prisma.client.article.count()).toBe(0);
    expect(await h.prisma.client.redirect.count()).toBe(0);
    expect(await h.prisma.client.mediaAsset.count()).toBe(0);
  });

  it('importe les articles avec leurs redirections, puis ne refait rien au second passage', async () => {
    const { report, journal } = await run(false);
    expect(report.articles).toEqual({ created: 2, skipped: 0, failed: 2 });
    expect(report.redirects).toEqual({ created: 3, skipped: 0, failed: 0 });
    // Une illustration importée, une manquante (avertissement, l'article est quand même créé).
    expect(report.images).toEqual({ downloaded: 1, failed: 1 });
    expect(journal).toContainEqual(
      expect.objectContaining({ etape: 'image', element: '/2023/01/02/photo-manquante/' }),
    );
    // L'article est publié à sa date d'origine, assaini, avec son illustration réduite.
    const article = await h.prisma.client.article.findUniqueOrThrow({
      where: { slug: 'fete-du-fleuve' },
      include: { hero: true, categories: true, revisions: true },
    });
    expect(article).toMatchObject({ status: 'PUBLIE', authorId: admin.id });
    expect(article.publishedAt?.toISOString()).toBe('2024-05-12T10:00:00.000Z');
    expect(article.body).not.toContain('script');
    expect(article.hero).toMatchObject({ width: 2048, height: 1024, altText: 'Pirogues' });
    expect(article.categories).toHaveLength(1);
    expect(article.revisions).toHaveLength(1);
    // L'ancienne adresse mène à la nouvelle page.
    const resolved = await h.http
      .get('/api/v1/redirects/resolve?path=/2024/05/12/fete-du-fleuve/')
      .expect(200);
    expect(resolved.body).toEqual({ toPath: '/articles/fete-du-fleuve', statusCode: 301 });
    // L'article est visible sur le site.
    await h.http.get('/api/v1/articles/fete-du-fleuve').expect(200);
    // Trace dans l'audit.
    expect(await h.prisma.client.auditLog.count({ where: { action: 'article.importer' } })).toBe(2);
    // Second passage : tout est déjà fait.
    const again = await run(false);
    expect(again.report.articles).toEqual({ created: 0, skipped: 2, failed: 2 });
    expect(again.report.redirects).toEqual({ created: 0, skipped: 1, failed: 0 });
    expect(await h.prisma.client.article.count()).toBe(2);
  });
});
