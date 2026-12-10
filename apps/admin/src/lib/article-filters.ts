// Filtres de la liste des articles. Ils vivent dans l'adresse de la page (?q=...&statut=...),
// pour qu'on puisse partager une recherche, revenir en arrière ou recharger sans rien perdre.
// Chaque valeur est vérifiée avec le schéma de l'API : une valeur fausse est simplement ignorée.

// Schéma des filtres de l'API, et types des statuts.
import { adminArticleQuerySchema, type EditorialStatus } from '@ortm/domain';

// Champs du schéma, vérifiés un à un.
const shape = adminArticleQuerySchema.shape;

// Tris proposés.
export type ArticleSort = 'modifie' | 'cree' | 'titre';

// Filtres lus dans l'adresse.
export interface ArticleFilters {
  // Texte cherché (2 caractères au moins, sinon vide).
  q: string;
  // Statut choisi, ou vide pour tous.
  statut: EditorialStatus | '';
  // Seulement les articles de la personne connectée.
  mes: boolean;
  // Ordre de la liste.
  tri: ArticleSort;
  // Numéro de page.
  page: number;
}

// Nombre d'articles par page.
export const PAGE_SIZE = 20;

// Libellés des tris.
export const SORT_LABELS: Record<ArticleSort, string> = {
  modifie: 'Dernière modification',
  cree: 'Date de création',
  titre: 'Titre',
};

// Première valeur d'un paramètre d'URL.
function first(value: string | string[] | undefined): string | undefined {
  // Un paramètre répété donne une liste : on garde la première valeur.
  return Array.isArray(value) ? value[0] : value;
}

// Lit les filtres dans les paramètres d'URL.
export function readFilters(params: Record<string, string | string[] | undefined>): ArticleFilters {
  // Chaque champ est vérifié avec le schéma de l'API.
  const q = shape.q.safeParse(first(params['q']) || undefined);
  const statut = shape.status.safeParse(first(params['statut']) || undefined);
  const tri = shape.sort.safeParse(first(params['tri']) || undefined);
  const page = shape.page.safeParse(first(params['page']) || undefined);
  // Valeurs retenues, ou valeurs par défaut.
  return {
    q: (q.success && q.data) || '',
    statut: (statut.success && statut.data) || '',
    mes: first(params['mes']) === '1',
    tri: tri.success ? tri.data : 'modifie',
    page: page.success ? page.data : 1,
  };
}

// Paramètres envoyés à l'API.
export function toApiQuery(filters: ArticleFilters) {
  // Les valeurs vides ne sont pas envoyées.
  return {
    q: filters.q || undefined,
    status: filters.statut || undefined,
    mine: filters.mes ? 'true' : undefined,
    sort: filters.tri,
    page: filters.page,
    pageSize: PAGE_SIZE,
  };
}

// Adresse de la liste avec ces filtres (pour la pagination).
export function filtersHref(filters: ArticleFilters, page: number): string {
  // Seules les valeurs utiles apparaissent dans l'adresse.
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.statut) params.set('statut', filters.statut);
  if (filters.mes) params.set('mes', '1');
  if (filters.tri !== 'modifie') params.set('tri', filters.tri);
  if (page > 1) params.set('page', String(page));
  // Adresse finale.
  return params.size > 0 ? `/articles?${params}` : '/articles';
}
