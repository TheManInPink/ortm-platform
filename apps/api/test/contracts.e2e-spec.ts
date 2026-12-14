// Contrats utilisés par les fronts : tri des listes, requêtes GraphQL du site, documentation protégée.

// Schéma GraphQL construit par l'application.
import { GraphQLSchemaHost } from '@nestjs/graphql';
// Valeurs de tri permises pour chaque liste.
import { SORTS } from '@ortm/domain';
// Outils de test.
import { Harness, type TestUser } from './harness.js';

// Environnement de test.
let h: Harness;
// Comptes.
let journalist: TestUser, editor: TestUser, admin: TestUser;

// On démarre l'application une seule fois.
beforeAll(async () => {
  // Application complète.
  h = await Harness.start();
});
// On l'arrête à la fin.
afterAll(() => h?.stop());
// Données propres avant chaque test.
beforeEach(async () => {
  // Nettoyage.
  await h.reset();
  // Les comptes du parcours.
  journalist = await h.user('JOURNALISTE');
  editor = await h.user('EDITEUR');
  admin = await h.user('ADMIN');
});

// Publie un article de bout en bout et renvoie son identifiant d'URL.
async function publish(title: string): Promise<string> {
  // Rédaction.
  const draft = await h.draft(journalist, title);
  // Relecture et publication.
  await h.transition(journalist, draft.id, { action: 'SOUMETTRE', version: 1 }).expect(200);
  await h.transition(editor, draft.id, { action: 'APPROUVER', version: 2 }).expect(200);
  await h.transition(admin, draft.id, { action: 'PUBLIER', version: 3 }).expect(200);
  // Adresse publique.
  return draft.slug;
}

// Titres d'une liste publique triée.
const titles = async (query: string) =>
  (await h.http.get(`/api/v1/articles?${query}`).expect(200)).body.items.map(
    (item: { title: string }) => item.title,
  );

// Tri.
describe('tri des listes', () => {
  // Les valeurs autorisées.
  it('trie les articles par date ou par titre', async () => {
    // Trois articles publiés dans cet ordre.
    for (const title of ['Bamako', 'Ségou', 'Kayes']) await publish(title);
    // Par défaut : le plus récent d'abord.
    expect(await titles('')).toEqual(['Kayes', 'Ségou', 'Bamako']);
    // Du plus ancien au plus récent.
    expect(await titles('sort=ancien')).toEqual(['Bamako', 'Ségou', 'Kayes']);
    // Par titre.
    expect(await titles('sort=titre')).toEqual(['Bamako', 'Kayes', 'Ségou']);
  });

  // Pertinence.
  it('classe par pertinence seulement quand on cherche un texte', async () => {
    // Deux articles, dont un seul parle beaucoup du festival.
    await publish('Le festival du Niger');
    await publish('Économie du Niger');
    // Sans recherche : refusé, avec un message sur le champ « sort ».
    const refused = await h.http.get('/api/v1/articles?sort=pertinence').expect(400);
    expect(refused.body.errors[0].field).toBe('sort');
    // Avec recherche : l'article le plus pertinent arrive en premier.
    expect(await titles('q=festival&sort=pertinence')).toEqual(['Le festival du Niger']);
  });

  // Valeurs inconnues.
  it('refuse un tri qui n’est pas dans la liste', async () => {
    // Tentative de tri sur une colonne interne.
    const refused = await h.http.get('/api/v1/articles?sort=authorId').expect(400);
    expect(refused.body.code).toBe('VALIDATION');
    // Même chose pour une autre liste.
    await h.http.get('/api/v1/newscasts?sort=titre').expect(400);
  });

  // GraphQL : même tri qu'en REST, et valeurs permises écrites dans le schéma.
  it('documente et applique le tri dans GraphQL', async () => {
    // Trois articles publiés dans cet ordre.
    for (const title of ['Bamako', 'Ségou', 'Kayes']) await publish(title);
    // Tri par titre demandé en GraphQL.
    const response = await h.graphql('{ articles(sort: "titre") { items { title } } }').expect(200);
    const sorted = response.body.data.articles.items.map((item: { title: string }) => item.title);
    expect(sorted).toEqual(['Bamako', 'Kayes', 'Ségou']);
    // Requêtes du schéma servi par l'application.
    const fields = h.app.get(GraphQLSchemaHost).schema.getQueryType()?.getFields() ?? {};
    // Texte d'aide de l'argument « sort » d'une requête.
    const help = (name: string) =>
      fields[name]?.args.find((arg) => arg.name === 'sort')?.description;
    // Chaque liste annonce ses valeurs, puis sa valeur par défaut.
    expect(help('articles')).toBe(`Tri : ${SORTS.articles.join(', ')} (par défaut : recent)`);
    expect(help('newscasts')).toBe(`Tri : ${SORTS.newscasts.join(', ')} (par défaut : recent)`);
    expect(help('documents')).toBe(`Tri : ${SORTS.documents.join(', ')} (par défaut : recent)`);
    expect(help('programs')).toBe(`Tri : ${SORTS.programs.join(', ')} (par défaut : ordre)`);
  });
});

// GraphQL du site public.
describe('requêtes GraphQL du site', () => {
  // Accueil.
  it('renvoie la page d’accueil complète en une requête', async () => {
    // Un article publié.
    await publish('Ouverture de la saison culturelle');
    // Requête.
    const response = await h
      .graphql(
        `{ home {
            today
            settings { siteName phone copyrightYear }
            channels { slug }
            categories { name }
            ticker { title }
            latestArticles { title publishedLabel }
            hero { kind article { title } }
            programs { title }
        } }`,
      )
      .expect(200);
    // Contenu.
    const home = response.body.data.home;
    expect(home.settings).toMatchObject({
      siteName: 'Office de Radio et Télévision du Mali',
      phone: '+223 20 21 20 19',
    });
    expect(home.channels).toHaveLength(5);
    expect(home.latestArticles[0].title).toBe('Ouverture de la saison culturelle');
    expect(home.hero[0]).toMatchObject({ kind: 'ARTICLE' });
  });

  // Émissions, créneaux et archives.
  it('donne les émissions, les créneaux des journaux et les mois des communiqués', async () => {
    // Un communiqué publié.
    await h
      .as(editor)
      .post('/api/v1/admin/communiques')
      .send({ title: 'Conseil', sessionDate: '2026-11-05', body: '<p>x</p>', status: 'PUBLIE' })
      .expect(201);
    // Plusieurs requêtes dans un seul appel.
    const response = await h
      .graphql(
        `{
          programs(sport: true, pageSize: 50) { total items { title isSport } }
          program(slug: "belle-epoque") { hostName region { name } episodes { total } }
          newscastSlots { slug time channel { slug } }
          communiqueArchive { year month count }
          documents { total }
        }`,
      )
      .expect(200);
    // Résultats.
    const data = response.body.data;
    expect(data.programs.items.every((item: { isSport: boolean }) => item.isSport)).toBe(true);
    expect(data.program).toMatchObject({
      hostName: 'Aguibou Coulibaly',
      region: { name: 'Koulikoro' },
    });
    expect(data.newscastSlots).toHaveLength(6);
    expect(data.communiqueArchive).toEqual([{ year: 2026, month: 11, count: 1 }]);
    expect(data.documents.total).toBe(0);
  });

  // Mêmes règles qu'en REST.
  it('applique la même validation qu’en REST', async () => {
    // Tri inconnu.
    const response = await h.graphql('{ articles(sort: "authorId") { total } }');
    expect(response.body.errors[0].extensions.code).toBe('VALIDATION');
    // Émission absente.
    const missing = await h.graphql('{ program(slug: "inconnue") { title } }');
    expect(missing.body.errors[0].extensions.code).toBe('INTROUVABLE');
  });
});

// Documentation en ligne.
describe('documentation protégée en staging', () => {
  // Application configurée comme le serveur de démonstration.
  let staging: Harness;
  // Identifiants de la documentation.
  const credentials = { user: 'recette', password: 'une-phrase-assez-longue' };

  // Démarrage avec la protection active.
  beforeAll(async () => {
    // Mêmes réglages que render.yaml.
    staging = await Harness.start({
      APP_ENV: 'staging',
      WEB_ORIGINS: 'https://ortm-demo.example',
      MFA_REQUIRED: 'true',
      RATE_LIMIT_ENABLED: 'true',
      // Secret partagé avec les serveurs Next.js, créé par Render.
      BFF_SHARED_SECRET: 'secret-partage-de-la-demonstration',
      SWAGGER_ENABLED: 'true',
      GRAPHQL_INTROSPECTION: 'true',
      DOCS_USER: credentials.user,
      DOCS_PASSWORD: credentials.password,
    });
  });
  // Arrêt.
  afterAll(() => staging?.stop());

  // Sans identifiants.
  it('demande un mot de passe pour Swagger et GraphiQL', async () => {
    // Swagger.
    const docs = await staging.http.get('/docs/openapi.json').expect(401);
    expect(docs.headers['www-authenticate']).toContain('Basic');
    // Page GraphiQL.
    await staging.http.get('/graphql').set('accept', 'text/html').expect(401);
    // Mauvais mot de passe.
    await staging.http.get('/docs/openapi.json').auth(credentials.user, 'faux').expect(401);
  });

  // Avec identifiants.
  it('ouvre la documentation avec les bons identifiants', async () => {
    // Swagger.
    await staging.http
      .get('/docs/openapi.json')
      .auth(credentials.user, credentials.password)
      .expect(200);
    // GraphiQL.
    await staging.http
      .get('/graphql')
      .set('accept', 'text/html')
      .auth(credentials.user, credentials.password)
      .expect(200);
  });

  // L'API elle-même reste libre d'accès.
  it('ne bloque pas les appels GraphQL ni les routes publiques', async () => {
    // Requête GraphQL normale, sans identifiants.
    const response = await staging.graphql('{ channels { slug } }').expect(200);
    expect(response.body.data.channels).toHaveLength(5);
    // Route REST publique.
    await staging.http.get('/api/v1/regions').expect(200);
  });
});
