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
