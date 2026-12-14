// Filtres des listes, lus dans l'adresse de la page et réécrits dans l'adresse des liens.
// Les filtres vivent dans l'URL : on peut partager une recherche, revenir en arrière et
// recharger la page sans rien perdre. Les valeurs sont nettoyées ici, avant d'aller à l'API,
// qui refuserait sinon la requête entière (une page d'erreur pour une faute de frappe).

// Valeurs de tri permises par le contrat de l'API.
import type { Sorts } from '@ortm/api-client';

// Paramètres d'adresse tels que Next.js les donne à une page.
export type SearchParams = Record<string, string | string[] | undefined>;

// Tri d'une liste d'articles.
export type ArticleSort = Sorts['articles'];

// Libellés des tris, dans l'ordre du menu.
export const ARTICLE_SORTS: { value: ArticleSort; label: string }[] = [
  { value: 'recent', label: 'Plus récents' },
  { value: 'ancien', label: 'Plus anciens' },
  { value: 'titre', label: 'Titre (A à Z)' },
  { value: 'pertinence', label: 'Pertinence de la recherche' },
];

// Filtres de la liste d'articles. Les noms des paramètres d'adresse sont en français.
export interface ArticleFilters {
  // Texte cherché (paramètre « q »).
  q?: string;
  // Identifiant d'URL de la catégorie (« categorie »).
  categorie?: string;
  // Identifiant d'URL de la région (« region »).
  region?: string;
  // Tri (« tri »).
  tri: ArticleSort;
  // Numéro de page (« page »).
  page: number;
}

// Forme d'un identifiant d'URL, la même que dans l'API.
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Plus grand numéro de page accepté par l'API.
const MAX_PAGE = 1000;

// Première valeur d'un paramètre (un paramètre répété donne un tableau).
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// L'identifiant d'URL a-t-il la bonne forme ? (sinon l'API refuserait la requête)
export function isSlug(value: string): boolean {
  return value.length <= 120 && SLUG.test(value);
}

// Identifiant d'URL valable, sinon rien.
function slug(value: string | string[] | undefined): string | undefined {
  const text = first(value)?.trim().toLowerCase();
  return text && isSlug(text) ? text : undefined;
}

// Numéro de page entre 1 et 1000, sinon 1.
export function pageNumber(value: string | string[] | undefined): number {
  const page = Number(first(value));
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

// Nombre entier dans un intervalle, sinon rien.
function integer(value: string | string[] | undefined, min: number, max: number) {
  const number = Number(first(value));
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

// Lit les filtres d'articles dans l'adresse.
export function parseArticleFilters(params: SearchParams): ArticleFilters {
  // Texte cherché : l'API demande entre 2 et 100 caractères.
  const text = first(params['q'])?.trim().replace(/\s+/g, ' ');
  const q = text && text.length >= 2 ? text.slice(0, 100) : undefined;
  // Tri demandé, s'il existe.
  const wanted = ARTICLE_SORTS.find((sort) => sort.value === first(params['tri']))?.value;
  // La pertinence n'a de sens qu'avec une recherche, et c'est le meilleur tri quand on cherche.
  const tri: ArticleSort =
    wanted === 'pertinence' && !q ? 'recent' : (wanted ?? (q ? 'pertinence' : 'recent'));
  // Filtres nettoyés.
  return {
    q,
    categorie: slug(params['categorie']),
    region: slug(params['region']),
    tri,
    page: pageNumber(params['page']),
  };
}

// Un filtre est-il actif ? (pour afficher le bouton de réinitialisation)
export function hasArticleFilters(filters: ArticleFilters): boolean {
  return Boolean(filters.q || filters.categorie || filters.region || filters.tri !== 'recent');
}

// Adresse de la liste d'articles pour des filtres donnés. Les valeurs par défaut sont omises :
// une même recherche a toujours la même adresse.
export function articlesHref(filters: Partial<ArticleFilters>): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.categorie) params.set('categorie', filters.categorie);
  if (filters.region) params.set('region', filters.region);
  // Le tri par défaut dépend de la recherche (pertinence avec un texte, sinon récents).
  const defaultSort = filters.q ? 'pertinence' : 'recent';
  if (filters.tri && filters.tri !== defaultSort) params.set('tri', filters.tri);
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  const search = params.toString();
  return search ? `/articles?${search}` : '/articles';
}

// Filtres des communiqués : jour, mois et année de la séance.
export interface CommuniqueFilters {
  // Jour du mois (« jour »).
  jour?: number;
  // Mois de 1 à 12 (« mois »).
  mois?: number;
  // Année (« annee »).
  annee?: number;
  // Numéro de page (« page »).
  page: number;
}

// Lit les filtres de communiqués dans l'adresse (mêmes bornes que l'API).
export function parseCommuniqueFilters(params: SearchParams): CommuniqueFilters {
  return {
    jour: integer(params['jour'], 1, 31),
    mois: integer(params['mois'], 1, 12),
    annee: integer(params['annee'], 1960, 2100),
    page: pageNumber(params['page']),
  };
}

// Adresse de la liste des communiqués pour des filtres donnés.
export function communiquesHref(filters: Partial<CommuniqueFilters>): string {
  const params = new URLSearchParams();
  if (filters.jour) params.set('jour', String(filters.jour));
  if (filters.mois) params.set('mois', String(filters.mois));
  if (filters.annee) params.set('annee', String(filters.annee));
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  const search = params.toString();
  return search ? `/communiques?${search}` : '/communiques';
}

// Filtres des journaux télévisés : chaîne, créneau et jour de diffusion.
export interface NewscastFilters {
  // Identifiant d'URL de la chaîne (« chaine »).
  chaine?: string;
  // Identifiant d'URL du créneau, par exemple jt-20h (« creneau »).
  creneau?: string;
  // Jour de diffusion au format AAAA-MM-JJ (« date »), celui du champ date du navigateur.
  date?: string;
  // Numéro de page (« page »).
  page: number;
}

// Jour de calendrier qui existe vraiment (le 31 février est refusé).
export function isDay(value: string): boolean {
  // Forme AAAA-MM-JJ.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Date réelle : JavaScript décale un jour impossible, on vérifie qu'il n'a rien changé.
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Lit les filtres de journaux dans l'adresse.
export function parseNewscastFilters(params: SearchParams): NewscastFilters {
  // Jour : seulement s'il existe.
  const day = first(params['date'])?.trim();
  return {
    chaine: slug(params['chaine']),
    creneau: slug(params['creneau']),
    date: day && isDay(day) ? day : undefined,
    page: pageNumber(params['page']),
  };
}

// Un filtre de journaux est-il actif ?
export function hasNewscastFilters(filters: NewscastFilters): boolean {
  return Boolean(filters.chaine || filters.creneau || filters.date);
}

// Adresse de la page des journaux pour des filtres donnés.
export function newscastsHref(filters: Partial<NewscastFilters>): string {
  const params = new URLSearchParams();
  if (filters.chaine) params.set('chaine', filters.chaine);
  if (filters.creneau) params.set('creneau', filters.creneau);
  if (filters.date) params.set('date', filters.date);
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  const search = params.toString();
  return search ? `/journaux?${search}` : '/journaux';
}

// Filtres des émissions : la chaîne de l'onglet choisi.
export interface ProgramFilters {
  // Identifiant d'URL de la chaîne (« chaine »), absent pour l'onglet « Tout ».
  chaine?: string;
  // Numéro de page (« page »).
  page: number;
}

// Lit les filtres d'émissions dans l'adresse.
export function parseProgramFilters(params: SearchParams): ProgramFilters {
  return { chaine: slug(params['chaine']), page: pageNumber(params['page']) };
}

// Adresse de la page des émissions pour un onglet et une page.
export function programsHref(filters: Partial<ProgramFilters>): string {
  const params = new URLSearchParams();
  if (filters.chaine) params.set('chaine', filters.chaine);
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  const search = params.toString();
  return search ? `/emissions?${search}` : '/emissions';
}

// Adresse d'une page de liste qui n'a que la pagination (replays de la page des directs).
export function pagedHref(path: string, page: number): string {
  return page > 1 ? `${path}?page=${page}` : path;
}

// L'adresse demandée est-elle déjà sous sa forme propre ? Faux si elle contient des champs vides
// (« ?q=&region= », envoyés par le formulaire), des valeurs refusées ou des paramètres inconnus.
// La page redirige alors vers la forme propre : une recherche n'a qu'une seule adresse.
export function isCleanSearch(params: SearchParams, href: string): boolean {
  // Paramètres de l'adresse propre.
  const clean = new URLSearchParams(href.split('?')[1] ?? '');
  // Paramètres reçus, en ignorant ceux qui n'ont pas de valeur.
  const received = Object.entries(params).filter(([, value]) => value !== undefined);
  // Même nombre de paramètres, et chacun a exactement la même valeur, une seule fois.
  return (
    received.length === clean.size &&
    received.every(([key, value]) => typeof value === 'string' && clean.get(key) === value)
  );
}
