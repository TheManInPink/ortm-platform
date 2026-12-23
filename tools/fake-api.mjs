// Fausse API pour les tests Playwright des deux fronts.
// Avec elle, les tests ne dépendent ni de PostgreSQL ni de la vraie API, et on peut simuler une
// panne ou une modification de contenu.
// - REST : sonde de santé, résolution des anciennes adresses, lettre d'information, médias,
//   fichiers des communiqués et des documents de la Direction.
// - Faux flux : un son WAV muet (radio, épisode) et un flux HLS en panne (« Flux indisponible »).
// - GraphQL : les requêtes du site sont exécutées pour de vrai sur le contrat de l'API
//   (apps/api/contract/schema.graphql), avec les données de démonstration ci-dessous. Une
//   requête qui ne respecte pas le contrat échoue donc ici comme elle échouerait en vrai.
// - Supervision : faux GlitchTip (/api/1/envelope/) et mesures de vitesse (/api/v1/web-vitals).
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
    // Le plus récent a aussi un texte, lu sur sa propre page.
    body:
      index === 1
        ? '<p>Le Conseil des ministres s’est réuni en sa session ordinaire au palais de Koulouba.</p><h2>Au titre du ministère de la Communication</h2><p>Le Conseil a adopté un projet de décret.</p>'
        : '',
    file: {
      downloadPath: `/api/v1/communiques/communique-${sessionDate}/download`,
      sizeBytes: 245_760,
      mimeType: 'application/pdf',
    },
  };
}

// Document de la Direction (appel d'offres, tarifs, biographie d'un ancien directeur général).
function makeDocument(id, type, title, extra = {}) {
  return {
    id,
    type,
    title,
    description: '',
    year: 2026,
    region: null,
    deadlineAt: null,
    publishedAt: '2026-12-01T09:00:00.000Z',
    file: {
      downloadPath: `/api/v1/documents/${id}/download`,
      sizeBytes: 524_288,
      mimeType: 'application/pdf',
    },
    ...extra,
  };
}

// Documents publiés : treize appels d'offres (deux pages de douze), dont un clos, deux grilles
// de tarifs et deux biographies, dont une rédigée sans fichier.
const DOCUMENTS = [
  makeDocument('d1', 'APPEL_OFFRES', 'Acquisition de caméras pour ORTM 2', {
    description: 'Fourniture de six caméras de reportage et de leurs accessoires.',
    deadlineAt: '2099-01-15T17:00:00.000Z',
    publishedAt: '2026-12-08T09:00:00.000Z',
  }),
  makeDocument('d2', 'APPEL_OFFRES', 'Rénovation du studio de Radio Rurale de Kayes', {
    region: { slug: 'kayes', name: 'Kayes' },
    deadlineAt: '2026-11-15T17:00:00.000Z',
    publishedAt: '2026-10-20T09:00:00.000Z',
  }),
  ...Array.from({ length: 11 }, (_, index) =>
    makeDocument(`d${index + 10}`, 'APPEL_OFFRES', `Appel d’offres numéro ${index + 3}`, {
      deadlineAt: '2099-03-01T17:00:00.000Z',
      publishedAt: `2026-09-${String(index + 10).padStart(2, '0')}T09:00:00.000Z`,
    }),
  ),
  makeDocument('d3', 'TARIF', 'Tarifs publicitaires 2027', {
    year: 2027,
    publishedAt: '2026-12-02T09:00:00.000Z',
    file: {
      downloadPath: '/api/v1/documents/d3/download',
      sizeBytes: 1_572_864,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  }),
  makeDocument('d4', 'TARIF', 'Tarifs des communiqués radio'),
  makeDocument('d5', 'BIOGRAPHIE_DG', 'Directeur général de 1992 à 1999', {
    description: 'Journaliste de formation.\nIl a lancé la deuxième chaîne de télévision.',
    year: null,
    file: null,
  }),
  makeDocument('d6', 'BIOGRAPHIE_DG', 'Directrice générale de 2005 à 2011', { year: null }),
];

// Chaînes, dans l'ordre réglé dans le back-office. Radio Mali a un flux audio simple, la
// Chaîne 2 un flux HLS qui ne répond pas, la Radio Rurale pas de flux du tout.
const CHANNELS = [
  { id: 'ch1', slug: 'ortm1', name: 'ORTM 1', type: 'TV', streamKind: null, streamUrl: null },
  { id: 'ch2', slug: 'ortm2', name: 'ORTM 2', type: 'TV', streamKind: null, streamUrl: null },
  {
    id: 'ch3',
    slug: 'radiomali',
    name: 'Radio Mali',
    type: 'RADIO',
    streamKind: 'AUDIO',
    streamUrl: `${base}/flux/radio-mali.wav`,
  },
  {
    id: 'ch4',
    slug: 'radiochaine2',
    name: 'Chaîne 2',
    type: 'RADIO',
    streamKind: 'HLS',
    streamUrl: `${base}/flux/chaine2.m3u8`,
  },
  {
    id: 'ch5',
    slug: 'radiorural',
    name: 'Radio Rurale',
    type: 'RADIO',
    streamKind: null,
    streamUrl: null,
  },
].map((channel) => ({
  ...channel,
  description: `Présentation de ${channel.name}.`,
  websiteUrl: null,
  logo: null,
}));
// Référence courte d'une chaîne (nom et identifiant d'URL).
const ref = (slug) => {
  const channel = CHANNELS.find((item) => item.slug === slug);
  return { slug: channel.slug, name: channel.name };
};
// Créneaux des journaux.
const SLOTS = [
  { id: 's1', slug: 'jt-13h', label: 'Journal de 13H', time: '13:00', channel: ref('ortm1') },
  { id: 's2', slug: 'jt-19h30', label: 'Journal de 19H30', time: '19:30', channel: ref('ortm2') },
  { id: 's3', slug: 'jt-20h', label: 'Journal de 20H', time: '20:00', channel: ref('ortm1') },
];
// Lecteur YouTube, comme l'API le décrit (identifiant de 11 caractères).
const youtube = (videoId) => ({
  kind: 'YOUTUBE',
  videoId,
  url: `https://www.youtube-nocookie.com/embed/${videoId}`,
});
// Journaux publiés [créneau, jour, titre, identifiant YouTube ou null].
const NEWSCASTS = [
  ['jt-13h', '2026-12-10', 'Journal de 13 heures', 'ORTMjt13h10'],
  ['jt-20h', '2026-12-09', 'Journal de 20 heures du 9 décembre', 'ORTMjt20h09'],
  ['jt-19h30', '2026-12-09', 'Kibaru du 9 décembre', 'ORTMkb19h09'],
  ['jt-13h', '2026-12-08', 'Journal de 13 heures du 8 décembre', null],
].map(([slotSlug, airDate, title, videoId], index) => {
  const slot = SLOTS.find((item) => item.slug === slotSlug);
  return {
    id: `n${index + 1}`,
    title,
    summary: `Les titres de « ${title} ».`,
    airDate,
    slot: { slug: slot.slug, label: slot.label, time: slot.time },
    channel: slot.channel,
    thumbnail: index === 0 ? image('journal', 'Présentatrice du journal de 13 heures') : null,
    player: videoId ? youtube(videoId) : null,
  };
});
// Émissions [identifiant d'URL, titre, chaîne, animation, sport].
const PROGRAMS = [
  ['performance', 'Performance', 'ortm1', 'Moussa Diallo', true],
  ['kibaru-magazine', 'Kibaru Magazine', 'ortm2', null, false],
  ['grand-dialogue', 'Grand Dialogue', 'radiomali', 'Fatoumata Sidibé', false],
  ['belle-epoque', 'Belle époque', 'radiochaine2', 'Aguibou Coulibaly', false],
  ['magazine-des-sports', 'Magazine des Sports', 'radiochaine2', null, true],
  ['les-paysans-ont-la-parole', 'Les paysans ont la parole', 'radiorural', null, false],
].map(([slug, title, channel, hostName, isSport], index) => ({
  id: `p${index + 1}`,
  slug,
  title,
  description: `Présentation de l’émission « ${title} ».`,
  hostName,
  isSport,
  channel: ref(channel),
  region: slug === 'belle-epoque' ? { slug: 'koulikoro', name: 'Koulikoro' } : null,
  cover: null,
}));
// Épisodes : un son pour la radio (avec transcription), une vidéo YouTube pour la télévision.
const EPISODES = {
  'belle-epoque': [
    {
      id: 'e1',
      slug: 'belle-epoque-les-orchestres',
      title: 'Les orchestres des années 1970',
      description: 'Retour sur les grands orchestres du Mali.',
      durationSec: 3300,
      transcript: 'Bonsoir et bienvenue dans Belle époque.',
      airedAt: '2026-12-06T21:00:00.000Z',
      player: { kind: 'FICHIER', videoId: null, url: `${base}/flux/episode.wav` },
    },
  ],
  performance: [
    {
      id: 'e2',
      slug: 'performance-les-aigles',
      title: 'Les Aigles avant la Coupe d’Afrique',
      description: 'Le point sur la sélection nationale.',
      durationSec: 1800,
      transcript: null,
      airedAt: '2026-12-07T19:00:00.000Z',
      player: youtube('ORTMperf001'),
    },
  ],
};
// Message de l'API pour un direct sans lecteur.
const NOTICES = {
  PLANIFIE: 'Le direct n’a pas encore commencé.',
  TERMINE: 'Le replay est en cours de préparation.',
  REPLAY_INDISPONIBLE: 'Le replay est momentanément indisponible.',
};
// Fabrique un direct dans un statut donné (le lecteur et le message suivent le statut).
function makeLive(id, slug, title, status, scheduledStartAt, videoId) {
  const live = {
    id,
    slug,
    title,
    description: `Présentation de « ${title} ».`,
    channel: ref('ortm1'),
    thumbnail: null,
    scheduledStartAt,
    videoId,
  };
  return withStatus(live, status);
}
// Applique un statut comme le fait l'API : lecteur seulement en direct ou en replay disponible.
function withStatus(live, status) {
  const playable = status === 'EN_DIRECT' || status === 'REPLAY_DISPONIBLE';
  const replay = ['TERMINE', 'REPLAY_DISPONIBLE', 'REPLAY_INDISPONIBLE'].includes(status);
  return {
    ...live,
    status,
    isLive: status === 'EN_DIRECT',
    startedAt: status === 'EN_DIRECT' || replay ? live.scheduledStartAt : null,
    endedAt: replay ? '2026-12-10T12:00:00.000Z' : null,
    player: playable ? youtube(live.videoId) : null,
    notice: NOTICES[status] ?? null,
  };
}
// Statuts visibles du public, et ceux de la liste des replays.
const PUBLIC_LIVE = [
  'PLANIFIE',
  'EN_DIRECT',
  'TERMINE',
  'REPLAY_DISPONIBLE',
  'REPLAY_INDISPONIBLE',
];
const REPLAY_LIVE = ['TERMINE', 'REPLAY_DISPONIBLE', 'REPLAY_INDISPONIBLE'];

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
    // Un direct en cours, un annoncé, un replay disponible, et un en test privé (invisible).
    lives: [
      makeLive(
        'l1',
        'session-assemblee',
        'Session plénière en direct',
        'EN_DIRECT',
        '2026-12-10T09:00:00.000Z',
        'ORTMlive001',
      ),
      makeLive(
        'l2',
        'conference-de-presse',
        'Conférence de presse du Gouvernement',
        'PLANIFIE',
        '2026-12-20T10:00:00.000Z',
        'ORTMlive002',
      ),
      makeLive(
        'l3',
        'match-des-aigles',
        'Match des Aigles du Mali',
        'REPLAY_DISPONIBLE',
        '2026-12-06T16:00:00.000Z',
        'ORTMlive003',
      ),
      makeLive(
        'l4',
        'essai-technique',
        'Essai technique',
        'EN_TEST',
        '2026-12-10T08:00:00.000Z',
        'ORTMlive004',
      ),
    ],
  };
  // Demandes reçues pour le flux HLS en panne.
  hlsRequests = 0;
}
// Nombre de demandes reçues pour le flux HLS en panne (déclaré avant le premier appel à reset).
let hlsRequests = 0;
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
        // Directs en cours, puis journaux du jour, puis articles (comme l'API).
        ...data.lives
          .filter((live) => live.status === 'EN_DIRECT')
          .map((live) => ({ kind: 'DIRECT', live })),
        ...NEWSCASTS.filter((newscast) => newscast.airDate === '2026-12-10').map((newscast) => ({
          kind: 'JOURNAL',
          newscast,
        })),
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
  // Un communiqué et son texte.
  communique: ({ slug }) => {
    const communique = data.communiques.find((item) => item.slug === slug);
    if (!communique) throw notFound('Communiqué introuvable');
    return communique;
  },
  // Documents de la Direction filtrés par type, les plus récents d'abord.
  documents: ({ page = 1, pageSize = 20, type }) =>
    paginate(
      DOCUMENTS.filter((item) => !type || item.type === type).sort((a, b) =>
        b.publishedAt.localeCompare(a.publishedAt),
      ),
      page,
      pageSize,
    ),
  // Communiqués filtrés par date de séance.
  communiques: ({ page = 1, pageSize = 20, year, month, day }) => {
    const items = data.communiques.filter((item) => {
      const [y, m, d] = item.sessionDate.split('-').map(Number);
      return (!year || y === year) && (!month || m === month) && (!day || d === day);
    });
    return paginate(items, page, pageSize);
  },
  // Chaînes.
  channels: () => CHANNELS,
  // Créneaux des journaux.
  newscastSlots: () => SLOTS,
  // Journaux filtrés par chaîne, créneau et date.
  newscasts: ({ page = 1, pageSize = 20, channel, slot, date }) =>
    paginate(
      NEWSCASTS.filter(
        (item) =>
          (!channel || item.channel.slug === channel) &&
          (!slot || item.slot.slug === slot) &&
          (!date || item.airDate === date),
      ),
      page,
      pageSize,
    ),
  // Émissions filtrées par chaîne et par sport.
  programs: ({ page = 1, pageSize = 20, channel, sport }) =>
    paginate(
      PROGRAMS.filter(
        (item) =>
          (!channel || item.channel.slug === channel) &&
          (sport === undefined || sport === null || item.isSport === sport),
      ),
      page,
      pageSize,
    ),
  // Une émission et ses épisodes.
  program: ({ slug, page = 1, pageSize = 20 }) => {
    const program = PROGRAMS.find((item) => item.slug === slug);
    if (!program) throw notFound('Émission introuvable');
    return { ...program, episodes: paginate(EPISODES[slug] ?? [], page, pageSize) };
  },
  // Directs en cours et annoncés.
  lives: ({ page = 1, pageSize = 20 }) =>
    paginate(
      data.lives.filter((live) => live.status === 'EN_DIRECT' || live.status === 'PLANIFIE'),
      page,
      pageSize,
    ),
  // Directs en cours.
  currentLives: () => data.lives.filter((live) => live.status === 'EN_DIRECT'),
  // Replays, le plus récent d'abord.
  replays: ({ page = 1, pageSize = 20, channel }) =>
    paginate(
      data.lives
        .filter((live) => REPLAY_LIVE.includes(live.status))
        .filter((live) => !channel || live.channel.slug === channel),
      page,
      pageSize,
    ),
  // Un direct public.
  live: ({ slug }) => {
    const live = data.lives.find((item) => item.slug === slug && PUBLIC_LIVE.includes(item.status));
    if (!live) throw notFound('Direct introuvable');
    return live;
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
// Erreurs reçues par le faux GlitchTip, et mesures de vitesse envoyées par le site.
let errorEvents = [];
let webVitals = [];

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

// Son WAV muet d'une seconde (8 000 Hz, 8 bits, mono) : assez vrai pour la balise <audio>.
function silentWav() {
  const samples = 8000;
  const buffer = Buffer.alloc(44 + samples, 128);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(8000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples, 40);
  return buffer;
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

  // Faux GlitchTip : une enveloppe a trois lignes, l'événement est la dernière. Les fronts lui
  // envoient leurs erreurs quand SENTRY_DSN vaut http://cle@127.0.0.1:<port>/1.
  if (request.method === 'POST' && url.pathname === '/api/1/envelope/') {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const [, , event] = Buffer.concat(chunks).toString('utf8').split('\n');
    errorEvents = [...errorEvents, JSON.parse(event)].slice(-20);
    return json(response, 200, {});
  }

  // Mesures de vitesse du site.
  if (request.method === 'POST' && url.pathname === '/api/v1/web-vitals') {
    webVitals = [
      ...webVitals,
      { ...(await readJson(request)), serverKey: Boolean(request.headers['x-bff-key']) },
    ].slice(-20);
    response.writeHead(204);
    return response.end();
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

  // Faux flux audio et son d'épisode : un WAV muet.
  if (request.method === 'GET' && /^\/flux\/[\w-]+\.wav$/.test(url.pathname)) {
    response.writeHead(200, { 'content-type': 'audio/wav', 'access-control-allow-origin': '*' });
    return response.end(silentWav());
  }

  // Flux HLS de la Chaîne 2 : toujours en panne, pour le message « Flux indisponible ».
  if (url.pathname === '/flux/chaine2.m3u8') {
    hlsRequests += 1;
    return json(
      response,
      404,
      { status: 404, code: 'INTROUVABLE' },
      {
        'access-control-allow-origin': '*',
      },
    );
  }

  // Pièce jointe d'un communiqué ou fichier d'un document de la Direction (un PDF minimal).
  if (
    request.method === 'GET' &&
    /^\/api\/v1\/(communiques\/[\w-]+|documents\/d\d+)\/download$/.test(url.pathname)
  ) {
    response.writeHead(200, { 'content-type': 'application/pdf' });
    return response.end('%PDF-1.4\n%%EOF\n');
  }

  // Commandes réservées aux tests.
  // Lecture de l'état.
  if (request.method === 'GET' && url.pathname === '/__test/etat') {
    return json(response, 200, {
      ready,
      lastRequestId,
      lastSubscription,
      graphqlCalls,
      hlsRequests,
      errorEvents,
      webVitals,
    });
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
  // Nouveau statut d'un direct, comme après une action de la régie : { slug, status }.
  if (request.method === 'POST' && url.pathname === '/__test/direct') {
    const body = await readJson(request);
    const index = data.lives.findIndex((item) => item.slug === body?.slug);
    if (index < 0) return json(response, 404, { message: 'Direct inconnu' });
    data.lives[index] = withStatus(data.lives[index], String(body.status));
    return json(response, 200, { slug: body.slug, status: data.lives[index].status });
  }
  // Retour aux données de départ.
  if (request.method === 'POST' && url.pathname === '/__test/reinitialiser') {
    reset();
    ready = true;
    lastSubscription = null;
    graphqlCalls = [];
    errorEvents = [];
    webVitals = [];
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
