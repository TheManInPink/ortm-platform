// Rafraîchissement du site public : l'API prévient le site après chaque changement visible.
// Un petit serveur HTTP joue le rôle du site et note les demandes qu'il reçoit.

// Serveur HTTP de Node.js.
import { createServer, type Server } from 'node:http';
// Adresse d'écoute.
import type { AddressInfo } from 'node:net';
// Service qui garde le dernier envoi en cours.
import { RevalidationService } from '../src/infra/revalidation.service.js';
// Tâche planifiée testée directement.
import { ArticlesService } from '../src/modules/articles/articles.service.js';
// Outils de test.
import { Harness, type TestUser } from './harness.js';

// Secret partagé entre l'API et le faux site.
const SECRET = 'secret-de-rafraichissement-e2e-0123456789';

// Demande reçue par le faux site.
interface Received {
  // En-tête d'authentification.
  authorization: string | undefined;
  // Corps JSON.
  body: unknown;
}

// Environnement de test.
let h: Harness;
// Faux site et demandes reçues.
let site: Server;
const received: Received[] = [];
// Comptes.
let journalist: TestUser, editor: TestUser, admin: TestUser;

// Démarre le faux site, puis l'API qui pointe vers lui.
beforeAll(async () => {
  // Le faux site garde chaque demande et répond comme le vrai.
  site = createServer((request, response) => {
    // Lecture du corps.
    let raw = '';
    request.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    request.on('end', () => {
      // Mémorise la demande.
      received.push({ authorization: request.headers.authorization, body: JSON.parse(raw) });
      // Réponse positive.
      response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    });
  });
  // Port libre choisi par le système.
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
  const { port } = site.address() as AddressInfo;
  // API branchée sur ce faux site.
  h = await Harness.start({
    REVALIDATE_SECRET: SECRET,
    REVALIDATE_URL: `http://127.0.0.1:${port}/api/revalidate`,
  });
});
// Arrêt de l'API et du faux site.
afterAll(async () => {
  await h?.stop();
  await new Promise((resolve) => site?.close(resolve));
});
// Données neuves avant chaque test.
beforeEach(async () => {
  // Nettoyage.
  await h.reset();
  received.length = 0;
  // Comptes du circuit.
  journalist = await h.user('JOURNALISTE');
  editor = await h.user('EDITEUR');
  admin = await h.user('ADMIN');
});

// Attend la fin du dernier envoi de l'API.
const settled = () => h.app.get(RevalidationService).wait();

// Amène un article jusqu'au statut approuvé.
async function approved() {
  // Brouillon, soumission, approbation.
  const draft = await h.draft(journalist);
  await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
  await h.transition(editor, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
  return draft;
}

// Publication manuelle.
describe('rafraîchissement du site après une publication', () => {
  // Cas normal.
  it('prévient le site quand un article est publié, avec le secret', async () => {
    // Les étapes avant la publication ne changent rien pour le public.
    const draft = await approved();
    await settled();
    expect(received).toHaveLength(0);
    // Publication.
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    await settled();
    // Une demande, authentifiée, qui vise les articles.
    expect(received).toEqual([
      { authorization: `Bearer ${SECRET}`, body: { contents: ['articles'] } },
    ]);
  });

  // Retrait.
  it('prévient aussi le site quand un article publié est archivé', async () => {
    // Article publié.
    const draft = await approved();
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    await settled();
    // Archivage avec motif.
    await h
      .transition(admin, draft.id, { action: 'ARCHIVER', version: 4, reason: 'Doublon' })
      .expect(200);
    await settled();
    // Deux demandes : publication, puis retrait.
    expect(received).toHaveLength(2);
  });

  // Publication planifiée.
  it('prévient le site quand la tâche planifiée publie un article', async () => {
    // Article planifié dans une heure.
    const draft = await approved();
    const at = new Date(Date.now() + 3_600_000);
    await h
      .transition(admin, draft.id, {
        action: 'PLANIFIER',
        version: 3,
        scheduledAt: at.toISOString(),
      })
      .expect(200);
    await settled();
    expect(received).toHaveLength(0);
    // La tâche passe après l'échéance.
    expect(await h.app.get(ArticlesService).publishDue(new Date(at.getTime() + 1000))).toBe(1);
    await settled();
    // Le site est prévenu.
    expect(received).toEqual([
      { authorization: `Bearer ${SECRET}`, body: { contents: ['articles'] } },
    ]);
  });

  // Panne du site.
  it('publie quand même quand le site ne répond pas', async () => {
    // Le faux site s'arrête de répondre pendant ce test.
    site.closeAllConnections();
    const listener = site.listeners('request')[0] as (...args: unknown[]) => void;
    site.removeAllListeners('request');
    site.on('request', (_request, response) => response.writeHead(503).end());
    try {
      // Publication.
      const draft = await approved();
      const published = await h
        .transition(admin, draft.id, { action: 'PUBLIER', version: 3 })
        .expect(200);
      // L'article est bien publié, et l'envoi s'est terminé sans erreur.
      expect(published.body.status).toBe('PUBLIE');
      expect(await settled()).toBe(false);
    } finally {
      // Le faux site redevient normal.
      site.removeAllListeners('request');
      site.on('request', listener);
    }
  });
});

// Audiovisuel : journaux, émissions et directs.
describe('rafraîchissement des pages audiovisuelles', () => {
  // Contenus demandés par la dernière demande reçue.
  const lastContents = () => (received.at(-1)?.body as { contents: string[] }).contents;

  // Direct : chaque statut change la page du direct, et le début ou la fin change l'accueil.
  it('prévient le site à chaque étape d’un direct', async () => {
    // Planification : l'annonce apparaît dans la page des directs.
    const { body: live } = await h
      .as(admin)
      .post('/api/v1/admin/lives')
      .send({
        title: 'Direct suivi',
        scheduledStartAt: new Date(Date.now() + 60_000).toISOString(),
      })
      .expect(201);
    await settled();
    expect(lastContents()).toEqual(['directs']);
    // Test privé : seule la page du direct change (elle disparaît du public).
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/test`).expect(200);
    await settled();
    expect(lastContents()).toEqual(['directs']);
    // Début puis fin : l'accueil change aussi.
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/start`).expect(200);
    await settled();
    expect(lastContents()).toEqual(['directs', 'accueil']);
    await h.as(admin).post(`/api/v1/admin/lives/${live.id}/end`).expect(200);
    await settled();
    expect(lastContents()).toEqual(['directs', 'accueil']);
  });

  // Journal : l'accueil (journaux du jour) et la page des journaux.
  it('prévient le site quand un journal est enregistré', async () => {
    // Créneau du 20 heures.
    const slots = await h.http.get('/api/v1/newscast-slots').expect(200);
    const slot = slots.body.find((item: { slug: string }) => item.slug === 'jt-20h');
    // Brouillon de journal.
    await h
      .as(editor)
      .post('/api/v1/admin/newscasts')
      .send({ slotId: slot.id, airDate: '2026-12-01', title: 'JT de 20H' })
      .expect(201);
    await settled();
    expect(lastContents()).toEqual(['accueil', 'audiovisuel']);
  });

  // Document de la Direction : les pages de la Direction du site.
  it('prévient le site quand un document de la Direction est enregistré', async () => {
    // Biographie rédigée, publiée sans fichier.
    await h
      .as(admin)
      .post('/api/v1/admin/documents')
      .send({ type: 'BIOGRAPHIE_DG', title: 'Ancien directeur général', status: 'PUBLIE' })
      .expect(201);
    await settled();
    expect(lastContents()).toEqual(['direction']);
  });
});
