// Adresses du site public, partagées par le site (proxy.ts), le back-office et l'API.

// Débuts d'adresses des pages du nouveau site. Le site ne cherche pas de redirection pour
// elles, et l'API refuse d'enregistrer une ancienne adresse qui commence ainsi : elle ne
// servirait jamais, puisque la page du nouveau site passe avant.
export const SITE_PATH_PREFIXES = [
  '/articles',
  '/categories',
  '/regions',
  '/communiques',
  '/direction',
  '/journaux',
  '/emissions',
  '/directs',
  '/radios',
  '/sport',
  '/newsletter',
  '/api',
  '/sitemap.xml',
  '/robots.txt',
  '/_next',
] as const;

// Types de pages du site, pour les mesures de vitesse. On ne garde jamais l'adresse exacte : elle
// dirait ce que lit chaque visiteur, et elle créerait une série de mesures par article.
export const SITE_PAGE_KINDS = [
  'accueil',
  'articles',
  'article',
  'categorie',
  'region',
  'communiques',
  'communique',
  'direction',
  'journaux',
  'emissions',
  'emission',
  'directs',
  'direct',
  'radios',
  'sport',
  'newsletter',
  'autre',
] as const;
// Type d'une page.
export type SitePageKind = (typeof SITE_PAGE_KINDS)[number];

// Type de page d'une liste et type d'une page de détail, par premier morceau d'adresse.
const PAGE_KINDS: Record<string, [list: SitePageKind, detail: SitePageKind]> = {
  articles: ['articles', 'article'],
  categories: ['autre', 'categorie'],
  regions: ['region', 'region'],
  communiques: ['communiques', 'communique'],
  direction: ['direction', 'direction'],
  journaux: ['journaux', 'journaux'],
  emissions: ['emissions', 'emission'],
  directs: ['directs', 'direct'],
  radios: ['radios', 'radios'],
  sport: ['sport', 'sport'],
  newsletter: ['newsletter', 'newsletter'],
};

// Type de la page à cette adresse : « /articles/un-titre » donne « article ».
export function sitePageKind(pathname: string): SitePageKind {
  // Morceaux de l'adresse, sans les vides.
  const [first, second] = pathname.split('/').filter(Boolean);
  if (!first) return 'accueil';
  // « Object.hasOwn » : une adresse comme « /constructor » n'est pas une clé du tableau.
  const kinds = Object.hasOwn(PAGE_KINDS, first) ? PAGE_KINDS[first] : undefined;
  return kinds?.[second ? 1 : 0] ?? 'autre';
}

// Vrai si l'adresse appartient au nouveau site (l'accueil compris).
export function isSitePath(path: string): boolean {
  // On ne regarde que le chemin, sans les paramètres ni l'ancre.
  const pathname = path.split(/[?#]/)[0] ?? path;
  // L'accueil, ou un début d'adresse connu suivi de rien ou d'un « / ».
  return (
    pathname === '/' ||
    SITE_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  );
}
