// Directs et replays, médias, documents, audiovisuel, site et GraphQL.

// Service testé directement pour la tâche planifiée.
import { LivesService } from '../src/modules/lives/lives.service.js';
// Outils de test.
import { Harness, type TestUser } from './harness.js';

// L’environnement de test.
let h: Harness;
// Les comptes de test.
let admin: TestUser, editor: TestUser, journalist: TestUser;
// On démarre l’application une seule fois.
beforeAll(async () => {
  // Application.
  h = await Harness.start();
});
// Arrêt.
afterAll(() => h?.stop());
// On repart de données propres.
beforeEach(async () => {
  // Nettoyage.
  await h.reset();
  // Les comptes de test.
  admin = await h.user('ADMIN');
  editor = await h.user('EDITEUR');
  journalist = await h.user('JOURNALISTE');
});

// Image PNG valide d'un pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
// Document PDF minimal.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

// Téléverse un fichier.
const upload = (user: TestUser, file: Buffer, name: string, fields: Record<string, string> = {}) =>
  Object.entries(fields).reduce(
    (call, [key, value]) => call.field(key, value),
    h.as(user).post('/api/v1/admin/media').attach('file', file, name),
  );

// Planifie un direct.
const plan = (user: TestUser, title = 'Conférence de presse') =>
  h
    .as(user)
    .post('/api/v1/admin/lives')
    .send({ title, scheduledStartAt: new Date(Date.now() + 60_000).toISOString() });

// Directs.
describe('directs et replay obligatoire', () => {
  // Cycle complet.
  it('est visible pendant le direct puis immédiatement dans les replays, à la même adresse', async () => {
    // Planification.
    const { body: live } = await plan(admin).expect(201);
    const url = `/api/v1/lives/${live.slug}`;
    // Annoncé, sans lecteur.
    const announced = await h.http.get(url).expect(200);
    expect(announced.body).toMatchObject({ status: 'PLANIFIE', isLive: false, player: null });
    // Test privé : invisible du public.
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/test`).expect(200);
    await h.http.get(url).expect(404);
    // Démarrage.
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(200);
    const onAir = await h.http.get(url).expect(200);
    expect(onAir.body.isLive).toBe(true);
    expect(onAir.body.player.url).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\//);
    // En tête de l'accueil.
    const home = await h.http.get('/api/v1/home').expect(200);
    expect(home.body.hero[0].kind).toBe('DIRECT');
    // Fin.
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/end`).expect(200);
    // IMMÉDIATEMENT dans les replays, avec un message d'attente.
    const replays = await h.http.get('/api/v1/replays').expect(200);
    expect(replays.body.items[0]).toMatchObject({
      slug: live.slug,
      status: 'TERMINE',
      player: null,
      notice: 'Le replay est en cours de préparation.',
    });
    // L'archive devient prête chez le fournisseur.
    const broadcast = h.provider.broadcasts.get(live.externalId);
    if (broadcast) broadcast.replayReady = true;
    expect(await h.app.get(LivesService).reconcile()).toBe(1);
    // Replay lisible, même adresse.
    const replay = await h.http.get(url).expect(200);
    expect(replay.body.status).toBe('REPLAY_DISPONIBLE');
    expect(replay.body.player.videoId).toBe(live.externalId);
  });

  // Clé secrète.
  it('ne révèle la clé de diffusion qu’à un opérateur autorisé, et trace la consultation', async () => {
    // Direct.
    const { body: live } = await plan(admin).expect(201);
    const url = `/api/v1/admin/lives/${live.id}/ingest`;
    // Sans permission.
    await h.as(editor).get(url).expect(403);
    // Autorisé.
    const ingest = await h.as(admin).get(url).expect(200);
    expect(ingest.body.streamKey).toContain('simulation-');
    expect(ingest.headers['cache-control']).toBe('no-store');
    // Jamais en base, ni dans l'audit, ni dans les réponses publiques.
    const stored = JSON.stringify([
      await h.prisma.client.liveEvent.findMany(),
      (await h.http.get(`/api/v1/lives/${live.slug}`)).body,
    ]);
    expect(stored).not.toContain(ingest.body.streamKey);
    // On garde une trace dans le journal d’audit.
    expect(
      await h.prisma.client.auditLog.count({ where: { action: 'direct.cle_consultee' } }),
    ).toBe(1);
  });

  // On passe la main au service.
  it('permet à un compte habilité de gérer SES directs, pas ceux des autres', async () => {
    // Journaliste habilité.
    const operator = await h.user('JOURNALISTE', ['live:create', 'live:operate']);
    const { body: own } = await plan(operator).expect(201);
    const { body: foreign } = await plan(admin).expect(201);
    // Le sien.
    await h.as(operator).post(`/api/v1/admin/lives/${own.id}/start`).expect(200);
    // Celui d'un autre.
    for (const action of ['start', 'test', 'cancel', 'end'])
      await h.as(operator).post(`/api/v1/admin/lives/${foreign.id}/${action}`).expect(403);
    await h.as(operator).get(`/api/v1/admin/lives/${foreign.id}/ingest`).expect(403);
    // La fiche de régie suit la même règle : la sienne oui, celle d'un autre non.
    const sheet = await h.as(operator).get(`/api/v1/admin/lives/${own.id}`).expect(200);
    expect(sheet.body).toMatchObject({ id: own.id, status: 'EN_DIRECT' });
    expect(sheet.headers['cache-control']).toBe('no-store');
    await h.as(operator).get(`/api/v1/admin/lives/${foreign.id}`).expect(403);
    // Avec le droit de gestion, on lit aussi les directs des autres.
    await h.as(admin).get(`/api/v1/admin/lives/${own.id}`).expect(200);
    // Sa liste ne montre que les siens.
    expect((await h.as(operator).get('/api/v1/admin/lives')).body.total).toBe(1);
    // Journaliste non habilité.
    await plan(journalist).expect(403);
  });

  // Encodeur.
  it('refuse de démarrer si aucune image n’est reçue', async () => {
    // Direct sans encodeur.
    const { body: live } = await plan(admin).expect(201);
    const broadcast = h.provider.broadcasts.get(live.externalId);
    if (broadcast) broadcast.receiving = false;
    // Sinon, c’est refusé.
    const refused = await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(409);
    expect(refused.body.code).toBe('FLUX_ABSENT');
  });

  // Indestructible.
  it('ne peut être ni annulé ni supprimé après diffusion', async () => {
    // Direct commencé.
    const { body: live } = await plan(admin).expect(201);
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(200);
    // Annulation refusée.
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/cancel`).expect(409);
    // Suppression SQL refusée.
    await expect(h.prisma.client.liveEvent.delete({ where: { id: live.id } })).rejects.toThrow(
      /ne peut pas être supprimé/,
    );
  });

  // Rapprochement.
  it('constate un début et une fin faits directement dans YouTube Studio', async () => {
    // Direct.
    const { body: live } = await plan(admin).expect(201);
    const service = h.app.get(LivesService);
    const status = async () =>
      (await h.prisma.client.liveEvent.findUniqueOrThrow({ where: { id: live.id } })).status;
    // Démarré ailleurs.
    await h.provider.start(live.externalId);
    await service.reconcile();
    expect(await status()).toBe('EN_DIRECT');
    // Terminé ailleurs.
    await h.provider.complete(live.externalId);
    await service.reconcile();
    expect(await status()).toBe('TERMINE');
  });

  // Vidéo supprimée.
  it('garde la page accessible, avec un message, si YouTube perd la vidéo', async () => {
    // Direct terminé.
    const { body: live } = await plan(admin).expect(201);
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(200);
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/end`).expect(200);
    // Vidéo supprimée chez le fournisseur.
    const broadcast = h.provider.broadcasts.get(live.externalId);
    if (broadcast) broadcast.phase = 'absent';
    await h.app.get(LivesService).reconcile();
    // Toujours listé.
    const replays = await h.http.get('/api/v1/replays').expect(200);
    expect(replays.body.items[0]).toMatchObject({
      status: 'REPLAY_INDISPONIBLE',
      player: null,
      notice: 'Le replay est momentanément indisponible.',
    });
  });

  // Panne du fournisseur.
  it('une panne sur un direct n’empêche pas de traiter les suivants', async () => {
    // Deux directs terminés.
    const lives = [(await plan(admin, 'Un')).body, (await plan(admin, 'Deux')).body];
    for (const live of lives) {
      // Diffusion complète.
      await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(200);
      await h.as(admin).post(`/api/v1/admin/lives/${live.id}/end`).expect(200);
      // Archive prête.
      const broadcast = h.provider.broadcasts.get(live.externalId);
      if (broadcast) broadcast.replayReady = true;
    }
    // Le premier échoue.
    const spy = vi.spyOn(h.provider, 'state').mockRejectedValueOnce(new Error('Panne simulée'));
    // Le second est tout de même traité.
    expect(await h.app.get(LivesService).reconcile()).toBe(1);
    spy.mockRestore();
    // L'erreur est visible en régie.
    expect(await h.prisma.client.liveEvent.count({ where: { lastError: 'Panne simulée' } })).toBe(
      1,
    );
  });
});

// Module des médias.
describe('médias', () => {
  // Image.
  it('accepte une image réelle décrite et la sert avec des en-têtes sûrs', async () => {
    // Téléversement.
    const { body } = await upload(journalist, PNG, 'photo été.png', {
      altText: 'Vue du fleuve',
    }).expect(201);
    // Nom accentué conservé.
    expect(body.originalName).toBe('photo été.png');
    // Lecture publique.
    const read = await h.http.get(`/api/v1/media/${body.id}/content`).expect(200);
    expect(read.headers['content-type']).toBe('image/png');
    expect(read.headers['x-content-type-options']).toBe('nosniff');
    // L'image est réencodée par sharp (sans métadonnées) : on vérifie sa signature PNG et sa taille.
    expect(read.body.subarray(0, 8)).toEqual(PNG.subarray(0, 8));
    expect(body).toMatchObject({ width: 1, height: 1, mimeType: 'image/png' });
  });

  // Fichiers trompeurs.
  it('refuse les fichiers déguisés, les SVG et les images sans description', async () => {
    // Page HTML renommée en image.
    await upload(journalist, Buffer.from('<html><script>1</script></html>'), 'x.png', {
      altText: 'x',
    }).expect(415);
    // SVG.
    await upload(
      journalist,
      Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
      'x.svg',
      { altText: 'x' },
    ).expect(415);
    // Sans texte alternatif.
    expect((await upload(journalist, PNG, 'x.png').expect(400)).body.code).toBe('ALT_OBLIGATOIRE');
    // Sans fichier.
    await h.as(journalist).post('/api/v1/admin/media').field('altText', 'x').expect(400);
  });

  // Propriété.
  it('interdit de supprimer le média d’un autre', async () => {
    // Média.
    const { body } = await upload(journalist, PNG, 'x.png', { altText: 'x' }).expect(201);
    const url = `/api/v1/admin/media/${body.id}`;
    // Autre compte.
    await h.as(editor).delete(url).expect(403);
    // Auteur.
    await h.as(journalist).delete(url).expect(204);
    // Plus servi.
    await h.http.get(`/api/v1/media/${body.id}/content`).expect(404);
  });
});

// Documents.
describe('documents de la Direction', () => {
  // Appels d'offres et tarifs.
  it('ne sert un document qu’une fois publié, en téléchargement', async () => {
    // Fichier PDF.
    const { body: file } = await upload(admin, PDF, 'appel 2026.pdf').expect(201);
    // Appel d'offres en brouillon.
    const tender = {
      type: 'APPEL_OFFRES',
      title: 'Achat de caméras',
      year: 2026,
      mediaId: file.id,
      deadlineAt: '2026-12-31T17:00:00Z',
    };
    const { body: draft } = await h
      .as(admin)
      .post('/api/v1/admin/documents')
      .send(tender)
      .expect(201);
    // Tant qu'il est en brouillon, personne ne peut le télécharger.
    await h.http.get(`/api/v1/documents/${draft.id}/download`).expect(404);
    // On publie.
    await h
      .as(admin)
      .put(`/api/v1/admin/documents/${draft.id}`)
      .send({ ...tender, status: 'PUBLIE' })
      .expect(200);
    // Le fichier part en pièce jointe, jamais affiché dans la page.
    const download = await h.http.get(`/api/v1/documents/${draft.id}/download`).expect(200);
    expect(download.headers['content-disposition']).toContain('attachment');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    // Il apparaît dans la liste filtrée.
    const list = await h.http.get('/api/v1/documents?type=APPEL_OFFRES&year=2026').expect(200);
    expect(list.body.items[0]).toMatchObject({
      title: 'Achat de caméras',
      file: { mimeType: 'application/pdf' },
    });
  });

  // Types retirés.
  it('refuse les anciens types BAC, DEF et CV, retirés du projet', async () => {
    // Chaque ancien type.
    for (const type of ['RESULTAT_BAC', 'RESULTAT_DEF', 'CV_AGENT'])
      await h.as(admin).post('/api/v1/admin/documents').send({ type, title: 'x' }).expect(400);
    // Un rédacteur sans droit ne crée pas de document.
    await h
      .as(journalist)
      .post('/api/v1/admin/documents')
      .send({ type: 'TARIF', title: 'x' })
      .expect(403);
  });

  // Back-office : les brouillons se listent et se relisent, sans jamais devenir publics.
  it('liste les documents de tous les statuts dans le back-office', async () => {
    // Fichier PDF et deux documents, dont un brouillon.
    const { body: file } = await upload(admin, PDF, 'tarifs 2027.pdf').expect(201);
    const { body: draft } = await h
      .as(admin)
      .post('/api/v1/admin/documents')
      .send({ type: 'TARIF', title: 'Tarifs publicitaires 2027', mediaId: file.id, year: 2027 })
      .expect(201);
    await h
      .as(admin)
      .post('/api/v1/admin/documents')
      .send({ type: 'BIOGRAPHIE_DG', title: 'Biographie', status: 'PUBLIE' })
      .expect(201);
    // La liste publique n'a que le document publié.
    expect((await h.http.get('/api/v1/documents').expect(200)).body.total).toBe(1);
    // Celle du back-office a les deux, et se filtre par statut et par type.
    const all = await h.as(admin).get('/api/v1/admin/documents').expect(200);
    expect(all.body.total).toBe(2);
    const drafts = await h
      .as(admin)
      .get('/api/v1/admin/documents?status=BROUILLON&type=TARIF')
      .expect(200);
    expect(drafts.body.items).toEqual([
      expect.objectContaining({ id: draft.id, status: 'BROUILLON', publishedAt: null }),
    ]);
    // La fiche donne ce qu'il faut pour le formulaire : fichier, région et nom du fichier.
    const one = await h.as(admin).get(`/api/v1/admin/documents/${draft.id}`).expect(200);
    expect(one.body).toMatchObject({
      mediaId: file.id,
      regionId: null,
      fileName: 'tarifs 2027.pdf',
      file: { sizeBytes: PDF.length },
    });
    // Un document inconnu : 404, en lecture comme en modification.
    const unknown = '00000000-0000-7000-8000-000000000000';
    await h.as(admin).get(`/api/v1/admin/documents/${unknown}`).expect(404);
    await h
      .as(admin)
      .put(`/api/v1/admin/documents/${unknown}`)
      .send({ type: 'TARIF', title: 'x' })
      .expect(404);
    // Sans la permission document:manage, rien ne se lit.
    await h.as(editor).get('/api/v1/admin/documents').expect(403);
    await h.as(editor).get(`/api/v1/admin/documents/${draft.id}`).expect(403);
  });

  // Back-office : communiqués de tous les statuts.
  it('liste les communiqués de tous les statuts dans le back-office', async () => {
    // Un brouillon de 2026 et un communiqué publié de 2025.
    const { body: draft } = await h
      .as(editor)
      .post('/api/v1/admin/communiques')
      .send({ title: 'Conseil du 2 décembre', sessionDate: '2026-12-02' })
      .expect(201);
    await h
      .as(editor)
      .post('/api/v1/admin/communiques')
      .send({
        title: 'Conseil de mars',
        sessionDate: '2025-03-05',
        body: '<p>x</p>',
        status: 'PUBLIE',
      })
      .expect(201);
    // Le site ne voit que le communiqué publié.
    expect((await h.http.get('/api/v1/communiques').expect(200)).body.total).toBe(1);
    // Le back-office voit les deux, avec les mêmes filtres de date et le statut.
    const total = async (query: string) =>
      (await h.as(editor).get(`/api/v1/admin/communiques?${query}`).expect(200)).body.total;
    expect(await total('')).toBe(2);
    expect(await total('status=BROUILLON')).toBe(1);
    expect(await total('year=2026&month=12&day=2')).toBe(1);
    expect(await total('month=3&status=BROUILLON')).toBe(0);
    // La fiche garde la pièce jointe (aucune ici) et le statut.
    const one = await h.as(editor).get(`/api/v1/admin/communiques/${draft.id}`).expect(200);
    expect(one.body).toMatchObject({ status: 'BROUILLON', documentId: null, fileName: null });
    // Modifier un communiqué inconnu : 404.
    await h
      .as(editor)
      .put('/api/v1/admin/communiques/00000000-0000-7000-8000-000000000000')
      .send({ title: 'x', sessionDate: '2026-12-02' })
      .expect(404);
    // Une journaliste n'a pas communique:manage.
    await h.as(journalist).get('/api/v1/admin/communiques').expect(403);
  });

  // Communiqués.
  it('filtre les communiqués par année, mois et jour', async () => {
    // Trois sessions.
    for (const sessionDate of ['2025-03-05', '2026-03-11', '2026-04-08'])
      await h
        .as(editor)
        .post('/api/v1/admin/communiques')
        .send({
          title: `Conseil du ${sessionDate}`,
          sessionDate,
          body: '<p>Texte</p>',
          status: 'PUBLIE',
        })
        .expect(201);
    // Nombre de résultats.
    const total = async (query: string) =>
      (await h.http.get(`/api/v1/communiques?${query}`).expect(200)).body.total;
    // Combinaisons.
    expect(await total('year=2026')).toBe(2);
    expect(await total('year=2026&month=3')).toBe(1);
    expect(await total('year=2026&month=4&day=8')).toBe(1);
    expect(await total('month=3')).toBe(2);
    expect(await total('day=8')).toBe(1);
    expect(await total('year=2024')).toBe(0);
    // Périodes disponibles.
    const archive = await h.http.get('/api/v1/communiques/archive').expect(200);
    expect(archive.body[0]).toEqual({ year: 2026, month: 4, count: 1 });
  });
});

// Audiovisuel.
describe('journaux et émissions', () => {
  // Journal.
  it('publie un journal filtrable par chaîne, créneau et date', async () => {
    // Créneau du 20 heures.
    const slots = await h.http.get('/api/v1/newscast-slots').expect(200);
    expect(slots.body).toHaveLength(6);
    const slot = slots.body.find((item: { slug: string }) => item.slug === 'jt-20h');
    // Édition.
    const edition = { slotId: slot.id, airDate: '2026-12-01', title: 'JT de 20H' };
    // Publication sans source refusée.
    await h
      .as(editor)
      .post('/api/v1/admin/newscasts')
      .send({ ...edition, status: 'PUBLIE' })
      .expect(400);
    // Adresse non reconnue.
    await h
      .as(editor)
      .post('/api/v1/admin/newscasts')
      .send({ ...edition, provider: 'YOUTUBE', mediaRef: 'https://evil.example/v' })
      .expect(400);
    // On publie.
    const payload = {
      ...edition,
      status: 'PUBLIE',
      provider: 'YOUTUBE',
      mediaRef: 'https://youtu.be/dQw4w9WgXcQ',
    };
    await h.as(editor).post('/api/v1/admin/newscasts').send(payload).expect(201);
    // Doublon créneau + jour.
    await h.as(editor).post('/api/v1/admin/newscasts').send(payload).expect(409);
    // Les filtres de la recherche.
    const total = async (query: string) =>
      (await h.http.get(`/api/v1/newscasts?${query}`).expect(200)).body.total;
    expect(await total('channel=ortm1&slot=jt-20h&date=2026-12-01')).toBe(1);
    expect(await total('channel=ortm2')).toBe(0);
  });

  // Émissions.
  it('filtre les émissions et relie animateur et région', async () => {
    // Sport.
    const sport = await h.http.get('/api/v1/programs?sport=true&pageSize=50').expect(200);
    expect(sport.body.items.length).toBeGreaterThanOrEqual(5);
    // Exemple du cahier des charges.
    const program = await h.http.get('/api/v1/programs/belle-epoque').expect(200);
    expect(program.body).toMatchObject({
      hostName: 'Aguibou Coulibaly',
      region: { name: 'Koulikoro' },
      channel: { name: 'Chaîne 2' },
    });
  });
});

// Site.
describe('site', () => {
  // Référentiels.
  it('fournit les 19 régions, le district et les catégories dédupliquées', async () => {
    // Régions.
    const regions = await h.http.get('/api/v1/regions').expect(200);
    expect(regions.body).toHaveLength(20);
    expect(regions.body.at(-1).name).toBe('District de Bamako');
    // Catégories sans « Malii ».
    const categories = await h.http.get('/api/v1/categories').expect(200);
    expect(categories.body.map((c: { name: string }) => c.name)).not.toContain('Malii');
  });

  // Lettre d'information.
  it('applique le double consentement et la désinscription', async () => {
    // Adresse.
    const email = 'lectrice@exemple.ml';
    const post = (path: string, body: object) =>
      h.http.post(`/api/v1/newsletter/${path}`).send(body);
    // Consentement obligatoire.
    await post('subscribe', { email }).expect(400);
    // Piège à robots : rien n'est enregistré.
    await post('subscribe', { email, consent: true, website: 'spam' }).expect(202);
    expect(await h.prisma.client.newsletterSubscriber.count()).toBe(0);
    // Inscription réelle.
    await post('subscribe', { email, consent: true }).expect(202);
    const text = h.mail.outbox[0]?.text ?? '';
    const [confirmToken, unsubscribeToken] = [...text.matchAll(/#token=([\w-]+)/g)].map(
      (match) => match[1],
    );
    // Répétition immédiate : pas de second courriel.
    await post('subscribe', { email, consent: true }).expect(202);
    expect(h.mail.outbox).toHaveLength(1);
    // Confirmation unique.
    await post('confirm', { token: confirmToken }).expect(204);
    await post('confirm', { token: confirmToken }).expect(400);
    // Désinscription.
    await post('unsubscribe', { token: unsubscribeToken }).expect(204);
    const row = await h.prisma.client.newsletterSubscriber.findUniqueOrThrow({
      where: { email },
    });
    expect(row.status).toBe('DESINSCRIT');
  });

  // Redirections.
  it('résout les anciennes adresses et refuse les boucles', async () => {
    // On enregistre.
    const save = (fromPath: string, toPath: string) =>
      h.as(admin).put('/api/v1/admin/redirects').send({ fromPath, toPath });
    await save('/ancien', '/nouveau').expect(200);
    // Résolution.
    const resolved = await h.http.get('/api/v1/redirects/resolve?path=/ancien').expect(200);
    expect(resolved.body).toEqual({ toPath: '/nouveau', statusCode: 301 });
    // Boucle indirecte.
    expect((await save('/nouveau', '/ancien').expect(400)).body.code).toBe('BOUCLE');
    // Destination externe.
    await save('/x', 'https://evil.example').expect(400);
    // Une page du nouveau site passe toujours avant : la redirection est refusée.
    await save('/direction/tarifs', '/nouveau').expect(400);
  });

  // Paramètres.
  it('modifie le logo et refuse une clé inconnue', async () => {
    // Image.
    const { body: logo } = await upload(admin, PNG, 'logo.png', { altText: 'ORTM' }).expect(201);
    // On modifie.
    await h
      .as(admin)
      .patch('/api/v1/admin/settings')
      .send({ 'site.logoMediaId': logo.id })
      .expect(200);
    const settings = await h.http.get('/api/v1/settings').expect(200);
    expect(settings.body['site.logoUrl']).toContain(logo.id);
    // Clé privée non exposée.
    expect(settings.body).not.toHaveProperty(['editorial.fourEyes']);
    // Clé inconnue.
    await h.as(admin).patch('/api/v1/admin/settings').send({ code: 'x' }).expect(400);
    // Remise en état pour les autres tests.
    await h
      .as(admin)
      .patch('/api/v1/admin/settings')
      .send({ 'site.logoMediaId': null })
      .expect(200);
  });
});

// GraphQL.
describe('GraphQL', () => {
  // Même parcours qu'en REST.
  it('permet le parcours éditorial complet avec les mêmes règles', async () => {
    // Création.
    const create = `mutation ($input: CreateArticleGqlInput!) {
      createArticle(input: $input) { id slug version status authorName }
    }`;
    const input = {
      title: 'Via GraphQL',
      excerpt: 'Chapeau',
      body: '<p>Texte</p><script>1</script>',
      categoryIds: [await h.categoryId()],
    };
    const created = await h.graphql(create, { input }, journalist).expect(200);
    const article = created.body.data.createArticle;
    expect(article.status).toBe('BROUILLON');
    // Transitions.
    const move = (user: TestUser, transition: object) =>
      h.graphql(
        `mutation ($id: ID!, $input: TransitionGqlInput!) {
          transitionArticle(id: $id, input: $input) { status version body }
        }`,
        { id: article.id, input: transition },
        user,
      );
    await move(journalist, { action: 'SOUMETTRE', version: 1 });
    await move(editor, { action: 'APPROUVER', version: 2 });
    // Refus identique à REST.
    const refused = await move(editor, { action: 'PUBLIER', version: 3 });
    expect(refused.body.errors[0].extensions).toMatchObject({ code: 'INTERDIT', status: 403 });
    // On publie.
    const published = await move(admin, { action: 'PUBLIER', version: 3 });
    expect(published.body.data.transitionArticle.status).toBe('PUBLIE');
    expect(published.body.data.transitionArticle.body).not.toContain('script');
    // Lecture publique sans compte.
    const read = await h.graphql('query ($slug: String!) { article(slug: $slug) { title } }', {
      slug: article.slug,
    });
    expect(read.body.data.article.title).toBe('Via GraphQL');
  });

  // Protection.
  it('refuse les accès anonymes, les données invalides et les requêtes abusives', async () => {
    // Code de la première erreur.
    const code = (response: { body: { errors?: { extensions?: { code?: string } }[] } }) =>
      response.body.errors?.[0]?.extensions?.code;
    // Anonyme.
    expect(code(await h.graphql('{ me { id } }'))).toBe('NON_AUTHENTIFIE');
    // Validation des entrées.
    expect(code(await h.graphql('{ articles(pageSize: 5000) { total } }'))).toBe('VALIDATION');
    // Trop de champs racine.
    const aliases = Array.from({ length: 11 }, (_, i) => `a${i}: articles { total }`).join(' ');
    expect(code(await h.graphql(`{ ${aliases} }`))).toBe('REQUETE_TROP_COMPLEXE');
    // Introspection fermée (comme en production).
    const introspection = await h.graphql('{ __schema { types { name } } }');
    expect(introspection.body.errors[0].message).toMatch(/introspection/i);
  });
});
