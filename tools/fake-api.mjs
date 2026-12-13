// Fausse API pour les tests Playwright des deux fronts.
// Avec elle, les tests ne dépendent ni de PostgreSQL ni de la vraie API, et on peut simuler une
// panne ou une modification de contenu.
// - REST : sonde de santé, résolution des anciennes adresses, lettre d'information, médias.
// - GraphQL : les requêtes du site sont exécutées pour de vrai sur le contrat de l'API
//   (apps/api/contract/schema.graphql), avec les données de démonstration ci-dessous. Une
//   requête qui ne respecte pas le contrat échoue donc ici comme elle échouerait en vrai.
// Lancement : FAKE_API_PORT=3190 node tools/fake-api.mjs

// Serveur HTTP de Node.js.
import { createServer } from 'node:http';
// Lecture du contrat GraphQL.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// Exécution de GraphQL, avec la même bibliothèque que l'API.
import { buildSchema, graphql, GraphQLError } from 'graphql';

// Port d'écoute, choisi par la configuration Playwright.
const port = Number(process.env.FAKE_API_PORT ?? 3190);
// Adresse de cette fausse API, pour les images et les pièces jointes.
const base = `http://127.0.0.1:${port}`;
// Schéma GraphQL de l'API, lu une fois au démarrage.
const schema = buildSchema(
  readFileSync(
    join(import.meta.dirname, '..', 'apps', 'api', 'contract', 'schema.graphql'),
    'utf8',
  ),
);

// Jetons de lettre d'information acceptés par la fausse API.
const VALID_TOKEN = 'jeton-de-test-valide-0123456789';

// Anciennes adresses connues : chemin (paramètres compris) vers nouvelle destination.
const REDIRECTS = new Map([
  [
    '/index.php?option=com_content&id=12',
    { toPath: '/articles/budget-2027-adopte', statusCode: 301 },
  ],
  ['/actualites/economie', { toPath: '/categories/economie', statusCode: 302 }],
]);

// Date « JJ MM, AAAA » comme l'API (format demandé par l'ORTM).
function label(iso) {
  const [year, month, day] = iso.slice(0, 10).split('-');
  return `${day} ${month}, ${year}`;
}

// Rubriques.
const CATEGORIES = [
  { id: 'c1', slug: 'politique', name: 'Politique' },
  { id: 'c2', slug: 'economie', name: 'Économie' },
  { id: 'c3', slug: 'societe', name: 'Société' },
  { id: 'c4', slug: 'sport', name: 'Sport' },
];
// Régions et district.
const REGIONS = [
  { id: 'r1', slug: 'kayes', name: 'Kayes', type: 'REGION', capital: 'Kayes' },
  { id: 'r2', slug: 'sikasso', name: 'Sikasso', type: 'REGION', capital: 'Sikasso' },
  {
    id: 'r3',
    slug: 'district-de-bamako',
    name: 'District de Bamako',
    type: 'DISTRICT',
    capital: null,
  },
];

// Image servie par la fausse API.
function image(name, altText) {
  return { id: `img-${name}`, url: `${base}/media/${name}.svg`, altText, credit: 'ORTM' };
}

// Fabrique un article complet. Le premier est l'article vedette des tests.
function makeArticle(index) {
  // Premier article : contenu fixe, que les tests cherchent par son titre.
  const first = index === 1;
  // Date de publication : un article par jour, le plus récent en premier.
  const day = String(10 - Math.min(index, 9)).padStart(2, '0');
  const month = index <= 9 ? '12' : '11';
  const publishedAt = `2026-${month}-${index <= 9 ? day : String(30 - index).padStart(2, '0')}T08:00:00.000Z`;
  // Rubrique et région tournantes.
  const category = first ? CATEGORIES[1] : CATEGORIES[index % CATEGORIES.length];
  const region = first ? REGIONS[2] : REGIONS[index % REGIONS.length];
  const title = first
    ? 'Le budget 2027 adopté en Conseil des ministres'
    : `Actualité numéro ${index}`;
  return {
    id: `a${index}`,
    slug: first ? 'budget-2027-adopte' : `actualite-${index}`,
    title,
    excerpt: first
      ? 'Le Gouvernement a adopté le projet de loi de finances pour l’année 2027.'
      : `Résumé de l’actualité numéro ${index}.`,
    body: first
      ? '<p>Le Conseil des ministres s’est réuni au palais de Koulouba.</p><h2>Les grandes lignes</h2><ul><li>Éducation</li><li>Santé</li></ul>'
      : `<p>Texte de l’actualité numéro ${index}.</p>`,
    byline: first ? 'Awa Traoré' : '',
    hero: index % 2 === 1 ? image(`article-${index}`, `Illustration de « ${title} »`) : null,
    isFeatured: index <= 2,
    publishedAt,
    publishedLabel: label(publishedAt),
    updatedAt: publishedAt,
    categories: [category],
    region: { id: region.id, slug: region.slug, name: region.name },
  };
}

// Communiqué du Conseil des ministres.
function makeCommunique(index, sessionDate) {
  return {
    id: `cm${index}`,
    slug: `communique-${sessionDate}`,
    title: `Communiqué du Conseil des ministres du ${sessionDate.split('-').reverse().join('/')}`,
    sessionDate,
    body: '',
    file: {
      downloadPath: `/api/v1/communiques/communique-${sessionDate}/download`,
      sizeBytes: 245_760,
      mimeType: 'application/pdf',
    },
  };
}

// Données modifiables par les tests, remises à zéro par /__test/reinitialiser.
let data;
// Construit les données de départ.
function reset() {
  data = {
    articles: Array.from({ length: 15 }, (_, index) => makeArticle(index + 1)),
    communiques: [
      '2026-12-03',
      '2026-11-26',
      '2026-11-19',
      '2026-11-12',
      '2026-10-29',
      '2026-10-15',
      '2026-09-24',
      '2026-07-09',
      '2026-03-04',
      '2025-12-17',
      '2025-06-11',
      '2025-01-08',
    ].map((date, index) => makeCommunique(index + 1, date)),
  };
}
reset();

// Pagination identique à celle de l'API.
function paginate(items, page = 1, pageSize = 20) {
  const size = Math.min(Math.max(pageSize, 1), 50);
  return {
    items: items.slice((page - 1) * size, page * size),
    page,
    pageSize: size,
    total: items.length,
    pageCount: Math.ceil(items.length / size),
  };
}

// Erreur GraphQL au format de l'API.
function notFound(message) {
  return new GraphQLError(message, { extensions: { code: 'INTROUVABLE', status: 404 } });
}

// Articles publiés, les plus récents en premier.
function sortedArticles() {
  return [...data.articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

// Résumé d'un article (sans le corps).
function summary({ body: _body, ...rest }) {
  return rest;
}

// Résolveurs des champs racine utilisés par le site.
const rootValue = {
  // Réglages publics.
  settings: () => ({
    siteName: 'Office de Radio et Télévision du Mali',
    logoUrl: `${base}/media/logo.svg`,
    communiquePhotoUrl: `${base}/media/conseil.svg`,
    address: 'Quartier du Fleuve\nBP 171, Bamako',
    phone: '+223 20 21 20 19',
    email: 'contact@ortm.test',
    facebook: 'https://www.facebook.com/ortm.test',
    x: null,
    youtube: 'https://www.youtube.com/@ortm.test',
    copyrightYear: new Date().getFullYear(),
  }),
  // Rubriques et régions.
  categories: () => CATEGORIES,
  regions: () => REGIONS,
  // Accueil : directs, puis journaux du jour, puis articles à la une.
  home: () => {
    const articles = sortedArticles();
    return {
      today: '2026-12-10',
      ticker: articles.slice(0, 3).map(summary),
      latestArticles: articles.slice(0, 12).map(summary),
      hero: [
        {
          kind: 'DIRECT',
          live: {
            id: 'l1',
            slug: 'session-assemblee',
            title: 'Session plénière en direct',
            description: 'Suivez les débats depuis Bamako.',
            status: 'EN_DIRECT',
            channel: { id: 'ch1', slug: 'ortm-1', name: 'ORTM 1' },
            player: {
              kind: 'youtube',
              url: 'https://www.youtube-nocookie.com/embed/test',
              videoId: 'test',
            },
          },
        },
        {
          kind: 'JOURNAL',
          newscast: {
            id: 'n1',
            title: 'Journal de 13 heures',
            summary: 'Les titres de la mi-journée.',
            airDate: '2026-12-10',
            slot: { id: 's1', slug: 'midi', label: 'Midi', time: '13:00' },
            channel: { id: 'ch1', slug: 'ortm-1', name: 'ORTM 1' },
            thumbnail: image('journal', 'Présentatrice du journal de 13 heures'),
            player: null,
          },
        },
        ...articles.slice(0, 2).map((article) => ({ kind: 'ARTICLE', article: summary(article) })),
      ],
    };
  },
  // Liste filtrée des articles.
  articles: ({ page = 1, pageSize = 20, q, category, region, sort = 'recent' }) => {
    // Filtres.
    let items = sortedArticles().filter(
      (article) =>
        (!category || article.categories.some((item) => item.slug === category)) &&
        (!region || article.region?.slug === region) &&
        (!q || `${article.title} ${article.excerpt}`.toLowerCase().includes(q.toLowerCase())),
    );
    // Tris (« pertinence » garde l'ordre récent ici).
    if (sort === 'ancien') items = items.reverse();
    if (sort === 'titre') items = [...items].sort((a, b) => a.title.localeCompare(b.title, 'fr'));
    return paginate(items.map(summary), page, pageSize);
  },
  // Article complet.
  article: ({ slug }) => {
    const article = data.articles.find((item) => item.slug === slug);
    if (!article) throw notFound('Article introuvable');
    // Articles liés : même rubrique.
    const related = sortedArticles()
      .filter(
        (item) => item.id !== article.id && item.categories[0].slug === article.categories[0].slug,
      )
      .slice(0, 3)
      .map(summary);
    return { ...article, related };
  },
  // Communiqués filtrés par date de séance.
  communiques: ({ page = 1, pageSize = 20, year, month, day }) => {
    const items = data.communiques.filter((item) => {
      const [y, m, d] = item.sessionDate.split('-').map(Number);
      return (!year || y === year) && (!month || m === month) && (!day || d === day);
    });
    return paginate(items, page, pageSize);
  },
  // Nombre de communiqués par mois.
  communiqueArchive: () => {
    const counts = new Map();
    for (const item of data.communiques) {
      const key = item.sessionDate.slice(0, 7);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].map(([key, count]) => ({
      year: Number(key.slice(0, 4)),
      month: Number(key.slice(5, 7)),
      count,
    }));
  },
};

// État simulé : l'API « répond » ou non.
let ready = true;
// Dernier identifiant de corrélation reçu, pour vérifier qu'il traverse le front.
let lastRequestId = null;
// Dernière inscription reçue (adresse et transmission de l'adresse IP du visiteur).
let lastSubscription = null;
// Dernières requêtes GraphQL reçues, avec ce qu'elles disent de l'appelant : le secret partagé
// (le serveur du site) et l'adresse d'un visiteur. On ne garde que leur présence.
let graphqlCalls = [];

// Envoie une réponse JSON.
function json(response, status, body, headers = {}) {
  // Même type de contenu que la vraie API.
  response.writeHead(status, { 'content-type': 'application/json', ...headers });
  response.end(JSON.stringify(body));
}

// Lit le corps JSON d'une requête.
async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
  } catch {
    return null;
  }
}

// Petite image SVG de couleur unie, pour les logos et les illustrations.
function svg(name) {
  const color = name === 'logo' ? '#29782c' : '#f6d11f';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90"><rect width="160" height="90" fill="${color}"/></svg>`;
}

// Traitement de chaque requête.
const server = createServer(async (request, response) => {
  // Adresse décomposée.
  const url = new URL(request.url ?? '/', base);
  // Identifiant de corrélation, gardé pour les vérifications des tests.
  const remember = () => (lastRequestId = request.headers['x-request-id'] ?? null);

  // Sonde de santé (back-office).
  if (request.method === 'GET' && url.pathname === '/api/v1/health/ready') {
    remember();
    return ready
      ? json(response, 200, { status: 'ok' })
      : json(response, 503, { status: 503, code: 'INDISPONIBLE' });
  }

  // GraphQL : exécution réelle sur le contrat de l'API.
  if (request.method === 'POST' && url.pathname === '/graphql') {
    // Panne simulée.
    if (!ready)
      return json(response, 503, {
        errors: [
          { message: 'Service indisponible', extensions: { code: 'INDISPONIBLE', status: 503 } },
        ],
      });
    const body = await readJson(request);
    // Trace de l'appel, limitée aux 50 derniers.
    graphqlCalls = [
      ...graphqlCalls,
      {
        operationName: body?.operationName ?? null,
        q: body?.variables?.q ?? null,
        serverKey: Boolean(request.headers['x-bff-key']),
        visitorIp: Boolean(request.headers['x-client-ip']),
      },
    ].slice(-50);
    const result = await graphql({
      schema,
      source: body?.query ?? '',
      variableValues: body?.variables ?? {},
      operationName: body?.operationName,
      rootValue,
    });
    return json(response, 200, result);
  }

  // Résolution d'une ancienne adresse.
  if (request.method === 'GET' && url.pathname === '/api/v1/redirects/resolve') {
    remember();
    const target = REDIRECTS.get(url.searchParams.get('path') ?? '');
    return target
      ? json(response, 200, target, { 'cache-control': 'public, max-age=300' })
      : json(response, 404, { status: 404, code: 'INTROUVABLE', message: 'Aucune redirection' });
  }

  // Inscription à la lettre d'information.
  if (request.method === 'POST' && url.pathname === '/api/v1/newsletter/subscribe') {
    remember();
    const body = await readJson(request);
    lastSubscription = {
      email: body?.email ?? null,
      consent: body?.consent ?? null,
      // L'adresse IP n'est crue qu'avec le secret partagé : on note seulement sa présence.
      forwardedIp: Boolean(request.headers['x-client-ip'] && request.headers['x-bff-key']),
    };
    response.writeHead(202);
    return response.end();
  }

  // Confirmation et désinscription.
  if (
    request.method === 'POST' &&
    (url.pathname === '/api/v1/newsletter/confirm' ||
      url.pathname === '/api/v1/newsletter/unsubscribe')
  ) {
    const body = await readJson(request);
    if (body?.token === VALID_TOKEN) {
      response.writeHead(204);
      return response.end();
    }
    return json(response, 400, {
      status: 400,
      code: 'JETON_INVALIDE',
      message: 'Lien invalide ou expiré',
    });
  }

  // Images.
  if (request.method === 'GET' && url.pathname.startsWith('/media/')) {
    response.writeHead(200, { 'content-type': 'image/svg+xml' });
    return response.end(svg(url.pathname.slice('/media/'.length, -'.svg'.length)));
  }

  // Pièce jointe d'un communiqué (un PDF minimal).
  if (request.method === 'GET' && /^\/api\/v1\/communiques\/[\w-]+\/download$/.test(url.pathname)) {
    response.writeHead(200, { 'content-type': 'application/pdf' });
    return response.end('%PDF-1.4\n%%EOF\n');
  }

  // Commandes réservées aux tests.
  // Lecture de l'état.
  if (request.method === 'GET' && url.pathname === '/__test/etat') {
    return json(response, 200, { ready, lastRequestId, lastSubscription, graphqlCalls });
  }
  // Panne ou retour à la normale : /__test/etat?ready=false
  if (request.method === 'POST' && url.pathname === '/__test/etat') {
    ready = url.searchParams.get('ready') !== 'false';
    return json(response, 200, { ready });
  }
  // Nouveau titre d'un article, pour tester le rafraîchissement du site.
  if (request.method === 'POST' && url.pathname === '/__test/titre') {
    const body = await readJson(request);
    const article = data.articles.find((item) => item.slug === body?.slug);
    if (!article) return json(response, 404, { message: 'Article inconnu' });
    article.title = String(body.title);
    return json(response, 200, { slug: article.slug, title: article.title });
  }
  // Retour aux données de départ.
  if (request.method === 'POST' && url.pathname === '/__test/reinitialiser') {
    reset();
    ready = true;
    lastSubscription = null;
    graphqlCalls = [];
    return json(response, 200, { ok: true });
  }

  // Toute autre adresse est inconnue.
  return json(response, 404, { status: 404, code: 'INTROUVABLE' });
});

// Écoute seulement sur la machine locale.
server.listen(port, '127.0.0.1', () => {
  // Message lu par la personne qui lance les tests.
  console.log(`Fausse API prête sur http://127.0.0.1:${port}`);
});
