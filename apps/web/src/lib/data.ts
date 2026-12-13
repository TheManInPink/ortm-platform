// Lecture des contenus du site public, en GraphQL, avec le cache de Next.js (rendu ISR).
// Chaque appel porte des étiquettes (« articles », « reglages »...) : quand l'API publie quelque
// chose, elle appelle /api/revalidate, qui invalide les étiquettes concernées. Les pages qui
// en dépendent sont alors reconstruites à la visite suivante. Sans cet appel, elles se
// reconstruisent de toute façon après quelques minutes (revalidate).

// En-têtes de la requête du visiteur (pour une recherche).
import { headers as requestHeaders } from 'next/headers';
// Déduplication des appels pendant le rendu d'une page (mise en page et page lisent les mêmes
// données).
import { cache } from 'react';
// Requêtes typées et fonction d'envoi du client partagé.
import {
  ApiRequestError,
  ArticleDocument,
  ArticlesDocument,
  CategoriesDocument,
  CategoryArticlesDocument,
  CommuniquesDocument,
  HomeDocument,
  LayoutDocument,
  RegionArticlesDocument,
  RegionsDocument,
  requestGraphql,
  SitemapArticlesDocument,
  SitemapReferencesDocument,
  type ArticleQuery,
  type ArticlesQuery,
  type ArticlesQueryVariables,
  type CommuniquesQuery,
  type CommuniquesQueryVariables,
  type GraphqlRequestOptions,
  type HomeQuery,
  type LayoutQuery,
  type TypedDocumentString,
} from '@ortm/api-client';
// Noms des contenus, partagés avec l'API qui demande les rafraîchissements.
import type { SiteContent } from '@ortm/domain';
// Adresse de l'API.
import { apiUrl } from './api';
// En-têtes qui disent à l'API pour qui on l'appelle (voir visitor.ts).
import { serverHeaders, visitorHeaders } from './visitor';

// Durées de vie du cache, en secondes. L'accueil change souvent (directs, journaux du jour) ;
// les autres pages attendent surtout l'appel de l'API après une publication.
export const REVALIDATE_HOME = 60;
export const REVALIDATE_CONTENT = 300;

// Réglages de cache d'un appel.
interface CacheOptions {
  // Étiquettes invalidées par /api/revalidate.
  tags: SiteContent[];
  // Durée de vie, en secondes.
  revalidate: number;
}

// Envoie une requête à l'API, avec les réglages de cache de Next.js.
async function query<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables,
  { tags, revalidate }: CacheOptions,
): Promise<TResult> {
  // Options du client. TypeScript ne sait pas résoudre le type conditionnel des variables pour
  // une requête quelconque, d'où la conversion : chaque fonction ci-dessous passe le bon type.
  const options = {
    baseUrl: apiUrl(),
    variables,
    // Le serveur lit pour lui-même : la clé seule, toujours la même, pour que l'API compte ces
    // lectures à part sans découper le cache. « next » est l'option de fetch propre à
    // Next.js : mise en cache et étiquettes.
    init: { headers: serverHeaders(), next: { revalidate, tags } },
  } as GraphqlRequestOptions<TVariables>;
  // Appel.
  return requestGraphql(document, options);
}

// Vrai pendant « next build ». L'API n'est pas joignable à ce moment-là en CI et dans Docker.
function isBuildPhase(): boolean {
  return process.env['NEXT_PHASE'] === 'phase-production-build';
}

// Pendant le build seulement, une API injoignable donne une page vide au lieu d'un échec : la
// page sera reconstruite dès la première visite après sa durée de vie, ou dès que l'API
// appellera /api/revalidate. En fonctionnement normal, l'erreur remonte : Next.js garde alors
// la dernière bonne version de la page en cache.
export async function withBuildFallback<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    // Cas normal.
    return await load();
  } catch (error) {
    // API absente pendant le build : on se contente du contenu de secours.
    if (isBuildPhase() && error instanceof ApiRequestError && error.code === 'API_INJOIGNABLE') {
      console.warn('API injoignable pendant le build : page de secours, reconstruite plus tard.');
      return fallback;
    }
    // Toute autre erreur est un vrai problème.
    throw error;
  }
}

// Mise en page commune. Elle ne doit jamais empêcher une page de s'afficher : sans API, on
// renvoie null et l'en-tête prend ses valeurs par défaut.
export const getLayout = cache(async (): Promise<LayoutQuery | null> => {
  try {
    // Réglages, bandeau, communiqués et rubriques.
    return await query(
      LayoutDocument,
      {},
      {
        tags: ['reglages', 'articles', 'communiques', 'referentiels'],
        revalidate: REVALIDATE_CONTENT,
      },
    );
  } catch (error) {
    // On le note pour l'exploitation, sans détail technique pour le visiteur.
    console.warn(
      `Mise en page sans données de l’API : ${error instanceof Error ? error.message : 'erreur'}`,
    );
    return null;
  }
});

// Accueil vide, utilisé pendant le build quand l'API est absente.
const EMPTY_HOME: HomeQuery = { home: { today: '', hero: [], latestArticles: [] } };

// Page d'accueil.
export const getHome = cache((): Promise<HomeQuery> =>
  withBuildFallback(
    () => query(HomeDocument, {}, { tags: ['accueil', 'articles'], revalidate: REVALIDATE_HOME }),
    EMPTY_HOME,
  ),
);

// Liste filtrée des articles, avec les catégories et les régions des filtres.
export async function getArticles(variables: ArticlesQueryVariables): Promise<ArticlesQuery> {
  // Sans mot cherché, la même liste sert à tous les visiteurs : elle passe par le cache.
  if (!variables.q)
    return query(ArticlesDocument, variables, {
      tags: ['articles', 'referentiels'],
      revalidate: REVALIDATE_CONTENT,
    });
  // Une recherche ne se répète presque jamais : le cache ne servirait à rien. On l'envoie donc
  // directement, au nom du visiteur. L'API la compte alors pour lui seul : quelqu'un qui
  // enchaîne les recherches est freiné sans bloquer les autres.
  return requestGraphql(ArticlesDocument, {
    baseUrl: apiUrl(),
    variables,
    init: { cache: 'no-store', headers: visitorHeaders(await requestHeaders()) },
  });
}

// Article complet, ou null s'il n'existe pas (ou plus) côté public.
export const getArticle = cache(async (slug: string): Promise<ArticleQuery['article'] | null> => {
  try {
    // Article et articles liés.
    const data = await query(
      ArticleDocument,
      { slug },
      { tags: ['articles'], revalidate: REVALIDATE_CONTENT },
    );
    return data.article;
  } catch (error) {
    // L'API répond 404 pour un article absent, non publié ou à l'adresse mal formée.
    if (error instanceof ApiRequestError && (error.status === 404 || error.status === 400))
      return null;
    // Autre problème : la page d'erreur s'affiche, ou l'ancienne version reste en cache.
    throw error;
  }
});

// Catégories (pendant le build, une liste vide si l'API est absente).
export const getCategories = cache(() =>
  withBuildFallback(
    () => query(CategoriesDocument, {}, { tags: ['referentiels'], revalidate: REVALIDATE_CONTENT }),
    { categories: [] },
  ),
);

// Régions et district (même règle).
export const getRegions = cache(() =>
  withBuildFallback(
    () => query(RegionsDocument, {}, { tags: ['referentiels'], revalidate: REVALIDATE_CONTENT }),
    { regions: [] },
  ),
);

// Page d'une catégorie.
export const getCategoryArticles = cache((slug: string) =>
  query(
    CategoryArticlesDocument,
    { slug },
    { tags: ['articles', 'referentiels'], revalidate: REVALIDATE_CONTENT },
  ),
);

// Page d'une région.
export const getRegionArticles = cache((slug: string) =>
  query(
    RegionArticlesDocument,
    { slug },
    { tags: ['articles', 'referentiels'], revalidate: REVALIDATE_CONTENT },
  ),
);

// Communiqués filtrés par date.
export function getCommuniques(variables: CommuniquesQueryVariables): Promise<CommuniquesQuery> {
  return query(CommuniquesDocument, variables, {
    tags: ['communiques'],
    revalidate: REVALIDATE_CONTENT,
  });
}

// Nombre maximal de pages d'articles lues pour le plan du site (50 articles par page, donc
// 5 000 articles). Au-delà, il faudra découper le plan avec generateSitemaps.
const SITEMAP_MAX_PAGES = 100;

// Contenus publiés pour le plan du site : articles, rubriques et régions.
export async function getSitemapData() {
  // Mêmes étiquettes que les pages : le plan suit les publications.
  const options: CacheOptions = {
    tags: ['articles', 'referentiels'],
    revalidate: REVALIDATE_CONTENT,
  };
  // Pendant le build sans API, le plan ne contient que les pages fixes.
  return withBuildFallback(
    async () => {
      // Rubriques, régions et première page d'articles en même temps.
      const [references, first] = await Promise.all([
        query(SitemapReferencesDocument, {}, options),
        query(SitemapArticlesDocument, { page: 1 }, options),
      ]);
      // Pages suivantes, s'il y en a.
      const pageCount = Math.min(first.articles.pageCount, SITEMAP_MAX_PAGES);
      const others = await Promise.all(
        Array.from({ length: Math.max(pageCount - 1, 0) }, (_, index) =>
          query(SitemapArticlesDocument, { page: index + 2 }, options),
        ),
      );
      // Tout ensemble.
      return {
        categories: references.categories,
        regions: references.regions,
        articles: [first, ...others].flatMap((page) => page.articles.items),
      };
    },
    { categories: [], regions: [], articles: [] },
  );
}
