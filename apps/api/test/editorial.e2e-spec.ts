// Parcours éditorial complet : le journaliste rédige, l'éditeur relit, l'administrateur publie,
// le visiteur consulte.

// Service testé directement pour la tâche planifiée.
import { ArticlesService } from '../src/modules/articles/articles.service.js';
// Outils de test.
import { Harness, type TestUser } from './harness.js';

// L’environnement de test.
let h: Harness;
// Les comptes de test.
let journalist: TestUser, otherJournalist: TestUser, editor: TestUser, admin: TestUser;

// On démarre l’application une seule fois.
beforeAll(async () => {
  // Application.
  h = await Harness.start();
});
// Arrêt.
afterAll(() => h?.stop());
// Données neuves avant chaque test.
beforeEach(async () => {
  // Nettoyage.
  await h.reset();
  // Les comptes de test.
  journalist = await h.user('JOURNALISTE');
  otherJournalist = await h.user('JOURNALISTE');
  editor = await h.user('EDITEUR');
  admin = await h.user('ADMIN');
});

// Amène un article jusqu'au statut approuvé.
async function approved() {
  // Brouillon.
  const draft = await h.draft(journalist);
  // On soumet.
  await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
  // Approbation.
  await h.transition(editor, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
  // Article.
  return draft;
}

// Parcours principal.
describe('parcours rédaction → publication → consultation', () => {
  // Chaîne complète.
  it('reste invisible du public jusqu’à la publication, puis devient consultable', async () => {
    // Le journaliste rédige.
    const draft = await h.draft(journalist);
    // Adresse publique.
    const url = `/api/v1/articles/${draft.slug}`;
    // Invisible.
    await h.http.get(url).expect(404);
    // On soumet.
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    // Toujours invisible.
    await h.http.get(url).expect(404);
    // L'éditeur approuve.
    await h.transition(editor, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
    // Toujours invisible.
    await h.http.get(url).expect(404);
    // L'éditeur n'a pas le droit de publier.
    await h.transition(editor, draft.id, { action: 'PUBLIER', version: 3 }).expect(403);
    // L'administrateur publie.
    const published = await h
      .transition(admin, draft.id, { action: 'PUBLIER', version: 3 })
      .expect(200);
    // Statut.
    expect(published.body.status).toBe('PUBLIE');
    // Le visiteur lit, sans compte.
    const read = await h.http.get(url).expect(200);
    // Contenu et signature de l'auteur.
    expect(read.body).toMatchObject({
      title: 'Festival sur le Niger',
      byline: `Compte ${journalist.username}`,
    });
    // Date au format demandé « JJ mois, AAAA ».
    expect(read.body.publishedLabel).toMatch(/^\d{2} \S+, \d{4}$/);
    // Aucun champ interne exposé.
    for (const field of ['status', 'version', 'authorId', 'reviews'])
      expect(read.body).not.toHaveProperty(field);
    // Présent dans la liste et sur l'accueil.
    expect((await h.http.get('/api/v1/articles')).body.total).toBe(1);
    expect((await h.http.get('/api/v1/home')).body.latestArticles).toHaveLength(1);
  });

  // Renvoi en correction.
  it('renvoie en correction avec un commentaire visible par l’auteur', async () => {
    // On soumet.
    const draft = await h.draft(journalist);
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    // Commentaire obligatoire.
    await h.transition(editor, draft.id, { action: 'DEMANDER_CORRECTION', version: 2 }).expect(400);
    // Renvoi.
    await h
      .transition(editor, draft.id, {
        action: 'DEMANDER_CORRECTION',
        version: 2,
        comment: 'Sourcer le chiffre',
      })
      .expect(200);
    // L'auteur voit le commentaire.
    const seen = await h.as(journalist).get(`/api/v1/admin/articles/${draft.id}`).expect(200);
    expect(seen.body.reviews[0].comment).toBe('Sourcer le chiffre');
    // Il corrige puis soumet à nouveau.
    await h
      .as(journalist)
      .patch(`/api/v1/admin/articles/${draft.id}`)
      .send({ version: 3, body: '<p>Chiffre sourcé.</p>' })
      .expect(200);
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 4 }).expect(200);
  });

  // Attribution.
  it('conserve l’auteur quand un éditeur corrige', async () => {
    // On soumet.
    const draft = await h.draft(journalist);
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    // Correction par l'éditeur.
    const fixed = await h
      .as(editor)
      .patch(`/api/v1/admin/articles/${draft.id}`)
      .send({ version: 2, title: 'Titre corrigé' })
      .expect(200);
    // Auteur inchangé.
    expect(fixed.body.authorId).toBe(journalist.id);
    // Historique : qui a modifié quoi.
    const revisions = await h
      .as(admin)
      .get(`/api/v1/admin/articles/${draft.id}/revisions`)
      .expect(200);
    expect(revisions.body.map((r: { version: number }) => r.version)).toEqual([3, 1]);
  });
});

// Contrôle d'accès.
describe('contrôle d’accès au niveau de la ressource', () => {
  // Cloisonnement entre journalistes.
  it('cache à un journaliste les articles d’un autre', async () => {
    // Brouillon.
    const draft = await h.draft(journalist);
    // Adresse.
    const url = `/api/v1/admin/articles/${draft.id}`;
    // Lecture, modification, versions et transition : introuvable.
    await h.as(otherJournalist).get(url).expect(404);
    await h.as(otherJournalist).patch(url).send({ version: 1, title: 'x' }).expect(404);
    await h.as(otherJournalist).get(`${url}/revisions`).expect(404);
    await h.transition(otherJournalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(404);
    // Absent de sa liste.
    const list = await h.as(otherJournalist).get('/api/v1/admin/articles').expect(200);
    expect(list.body.total).toBe(0);
  });

  // Verrouillage après soumission.
  it('interdit à l’auteur de modifier un article soumis', async () => {
    // On soumet.
    const draft = await h.draft(journalist);
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    // Modification refusée.
    const refused = await h
      .as(journalist)
      .patch(`/api/v1/admin/articles/${draft.id}`)
      .send({ version: 2, title: 'Nouveau' })
      .expect(409);
    expect(refused.body.code).toBe('STATUT_NON_MODIFIABLE');
  });

  // Publié = figé.
  it('interdit même à un administrateur de modifier un article publié sans le dépublier', async () => {
    // On publie.
    const draft = await approved();
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    // Modification refusée.
    await h
      .as(admin)
      .patch(`/api/v1/admin/articles/${draft.id}`)
      .send({ version: 4, title: 'x' })
      .expect(409);
  });

  // Quatre yeux.
  it('interdit d’approuver son propre article', async () => {
    // L'éditeur écrit et soumet.
    const draft = await h.draft(editor);
    await h.transition(editor, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    // Il ne peut pas s'approuver.
    const refused = await h
      .transition(editor, draft.id, { action: 'APPROUVER', version: 2 })
      .expect(403);
    expect(refused.body.code).toBe('QUATRE_YEUX');
    // Un autre le peut.
    await h.transition(admin, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
  });

  // Champs protégés.
  it('ignore les champs que le client n’a pas le droit de fixer', async () => {
    // Tentative d'usurpation et de publication directe.
    const response = await h
      .as(journalist)
      .post('/api/v1/admin/articles')
      .send({
        title: 'Tentative',
        authorId: admin.id,
        status: 'PUBLIE',
        isFeatured: true,
        publishedAt: '2020-01-01T00:00:00Z',
      })
      .expect(201);
    // Valeurs réelles.
    expect(response.body).toMatchObject({
      authorId: journalist.id,
      status: 'BROUILLON',
      isFeatured: false,
      publishedAt: null,
    });
  });
});

// Intégrité.
describe('intégrité', () => {
  // Conflit de version.
  it('renvoie 409 quand deux personnes modifient la même version', async () => {
    // Brouillon.
    const draft = await h.draft(journalist);
    // Adresse.
    const url = `/api/v1/admin/articles/${draft.id}`;
    // Première modification.
    await h.as(journalist).patch(url).send({ version: 1, title: 'Premier' }).expect(200);
    // Seconde, sur une version périmée.
    const refused = await h.as(editor).patch(url).send({ version: 1, title: 'Second' }).expect(409);
    expect(refused.body.code).toBe('VERSION_OBSOLETE');
  });

  // Clics simultanés.
  it('ne publie qu’une fois lors de deux demandes simultanées', async () => {
    // Article approuvé.
    const draft = await approved();
    // Deux demandes en parallèle.
    const results = await Promise.all([
      h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }),
      h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }),
    ]);
    // Une réussite, un conflit.
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    // Une seule trace.
    const count = await h.prisma.client.auditLog.count({ where: { action: 'article.publier' } });
    expect(count).toBe(1);
  });

  // Idempotence.
  it('rejoue la réponse pour une même clé d’idempotence', async () => {
    // Corps et clé.
    const body = { title: 'Une seule fois' };
    const call = (content: object) =>
      h
        .as(journalist)
        .post('/api/v1/admin/articles')
        .set('idempotency-key', 'cle-formulaire-1')
        .send(content);
    // Premier envoi.
    const first = await call(body).expect(201);
    // Second envoi identique.
    const second = await call(body).expect(201);
    expect(second.body.id).toBe(first.body.id);
    expect(second.headers['idempotent-replayed']).toBe('true');
    // Même clé, contenu différent.
    await call({ title: 'Autre' }).expect(409);
    // Un seul article.
    expect(await h.prisma.client.article.count()).toBe(1);
  });

  // Scripts injectés.
  it('assainit le HTML', async () => {
    // Contenu hostile.
    const response = await h
      .as(journalist)
      .post('/api/v1/admin/articles')
      .send({
        title: '<b>Titre</b>',
        body: '<p onclick="vol()">Texte</p><script>vol()</script><a href="javascript:vol()">x</a><img src="data:text/html,x"><iframe src="https://evil.example"></iframe><a href="https://ortm.ml">ok</a>',
      })
      .expect(201);
    // Titre en texte simple.
    expect(response.body.title).toBe('Titre');
    // Rien d'exécutable.
    expect(response.body.body).not.toMatch(/script|onclick|javascript:|data:|evil/);
    // Lien légitime sécurisé.
    expect(response.body.body).toContain('rel="noopener noreferrer"');
  });

  // Article incomplet.
  it('refuse de soumettre un article incomplet en listant les champs', async () => {
    // Brouillon vide.
    const draft = await h
      .as(journalist)
      .post('/api/v1/admin/articles')
      .send({ title: 'Vide', body: '<p> </p>' })
      .expect(201);
    // Soumission refusée.
    const refused = await h
      .transition(journalist, draft.body.id, { action: 'SOUMETTRE', version: 1 })
      .expect(400);
    expect(refused.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'body',
      'excerpt',
      'categoryIds',
    ]);
  });

  // Journal inviolable.
  it('rend le journal d’audit inviolable, même en SQL', async () => {
    // Une action auditée.
    await h.draft(journalist);
    // Modification refusée.
    await expect(h.prisma.client.$executeRaw`UPDATE audit_logs SET action = 'x'`).rejects.toThrow(
      /ajout seulement/,
    );
    // Suppression refusée.
    await expect(h.prisma.client.$executeRaw`DELETE FROM audit_logs`).rejects.toThrow(
      /ajout seulement/,
    );
  });

  // Contraintes SQL.
  it('refuse en base un article publié sans date', async () => {
    // Brouillon.
    const draft = await h.draft(journalist);
    // Écriture directe incohérente.
    await expect(
      h.prisma.client.article.update({ where: { id: draft.id }, data: { status: 'PUBLIE' } }),
    ).rejects.toThrow(/articles_published_check/);
  });
});

// Planification, archivage, une et recherche.
describe('planification, archivage et mise à la une', () => {
  // Publication différée.
  it('publie automatiquement à l’échéance, une seule fois', async () => {
    // Article approuvé.
    const draft = await approved();
    // Date passée refusée.
    await h
      .transition(admin, draft.id, {
        action: 'PLANIFIER',
        version: 3,
        scheduledAt: '2020-01-01T00:00:00Z',
      })
      .expect(400);
    // Échéance dans une heure.
    const dueAt = new Date(Date.now() + 3_600_000);
    await h
      .transition(admin, draft.id, {
        action: 'PLANIFIER',
        version: 3,
        scheduledAt: dueAt.toISOString(),
      })
      .expect(200);
    // Service utilisé par les routes.
    const articles = h.app.get(ArticlesService);
    // Avant l'échéance : rien.
    expect(await articles.publishDue()).toBe(0);
    await h.http.get(`/api/v1/articles/${draft.slug}`).expect(404);
    // À l'échéance, deux instances simultanées : une seule publication.
    const after = new Date(dueAt.getTime() + 1000);
    const counts = await Promise.all([articles.publishDue(after), articles.publishDue(after)]);
    expect(counts.sort()).toEqual([0, 1]);
    // Date de publication = échéance prévue.
    const row = await h.prisma.client.article.findUniqueOrThrow({ where: { id: draft.id } });
    expect(row.publishedAt?.toISOString()).toBe(dueAt.toISOString());
    // L'horloge réelle n'a pas encore atteint la date : le public ne voit toujours rien.
    await h.http.get(`/api/v1/articles/${draft.slug}`).expect(404);
  });

  // Archivage.
  it('retire du public un article archivé, avec motif', async () => {
    // On publie.
    const draft = await approved();
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    // Motif obligatoire.
    await h.transition(admin, draft.id, { action: 'ARCHIVER', version: 4 }).expect(400);
    // Archivage.
    await h
      .transition(admin, draft.id, { action: 'ARCHIVER', version: 4, reason: 'Obsolète' })
      .expect(200);
    // Plus visible.
    await h.http.get(`/api/v1/articles/${draft.slug}`).expect(404);
  });

  // Mise à la une.
  it('ne met à la une que des articles publiés, et l’archivage les retire', async () => {
    // Article approuvé.
    const draft = await approved();
    // Adresse.
    const url = `/api/v1/admin/articles/${draft.id}/feature`;
    // Refus avant publication.
    await h.as(admin).put(url).send({ featured: true }).expect(409);
    // On publie.
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    // À la une.
    await h.as(admin).put(url).send({ featured: true, rank: 5 }).expect(200);
    expect((await h.http.get('/api/v1/articles?featured=true')).body.total).toBe(1);
    // Archivage : la une est vidée sans intervention.
    await h
      .transition(admin, draft.id, { action: 'ARCHIVER', version: 4, reason: 'Fin' })
      .expect(200);
    expect((await h.http.get('/api/v1/articles?featured=true')).body.total).toBe(0);
  });

  // On cherche en base.
  it('trouve un article sans accents ni pluriel exact, et seulement s’il est public', async () => {
    // Article approuvé.
    const draft = await h.draft(journalist, 'Les élections régionales à Ségou');
    await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
    await h.transition(editor, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
    // On cherche en base.
    const search = async () =>
      (await h.http.get('/api/v1/articles').query({ q: 'election segou' }).expect(200)).body.total;
    // Non publié.
    expect(await search()).toBe(0);
    // Publié.
    await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
    expect(await search()).toBe(1);
    // Une recherche malveillante est traitée comme du texte.
    await h.http.get('/api/v1/articles').query({ q: "'; DROP TABLE articles; --" }).expect(200);
    expect(await search()).toBe(1);
  });
});
