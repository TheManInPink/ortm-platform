// Liste des articles avec recherche, filtres (rubrique, région), tri et pagination.
// Tous les choix vivent dans l'adresse de la page : on peut la partager ou la mettre en favori.
// La page dépend de l'adresse, donc elle est rendue à chaque visite, mais les appels à l'API
// passent par le cache de Next.js (mêmes étiquettes que les autres pages).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et redirection.
import Link from 'next/link';
import { redirect } from 'next/navigation';
// Composants.
import { ArticleGrid } from '../../components/article-card';
import { Pagination } from '../../components/pagination';
import {
  container,
  inputClass,
  labelClass,
  linkClass,
  pageTitle,
  primaryButton,
  secondaryButton,
} from '../../components/styles';
// Données.
import { getArticles } from '../../lib/data';
// Lecture et écriture des filtres.
import {
  ARTICLE_SORTS,
  articlesHref,
  hasArticleFilters,
  isCleanSearch,
  parseArticleFilters,
  type SearchParams,
} from '../../lib/filters';

// Nombre d'articles par page.
const PAGE_SIZE = 12;

// Propriétés reçues de Next.js.
interface ArticlesPageProps {
  searchParams: Promise<SearchParams>;
}

// Titre et adresse canonique selon les filtres.
export async function generateMetadata({ searchParams }: ArticlesPageProps): Promise<Metadata> {
  const filters = parseArticleFilters(await searchParams);
  return {
    title: filters.q ? `Recherche « ${filters.q} »` : 'Articles',
    description: 'Toute l’actualité publiée par l’ORTM, par rubrique et par région.',
    alternates: { canonical: articlesHref(filters) },
    // Les résultats de recherche n'ont pas leur place dans un moteur de recherche.
    robots: filters.q ? { index: false, follow: true } : undefined,
  };
}

// Composant serveur.
export default async function ArticlesPage({ searchParams }: ArticlesPageProps) {
  // Filtres nettoyés.
  const params = await searchParams;
  const filters = parseArticleFilters(params);
  // Adresse propre : sans champs vides ni valeurs refusées. Sinon, on y redirige.
  const href = articlesHref(filters);
  if (!isCleanSearch(params, href)) redirect(href);
  // Articles et listes des filtres.
  const { articles, categories, regions } = await getArticles({
    page: filters.page,
    pageSize: PAGE_SIZE,
    q: filters.q,
    category: filters.categorie,
    region: filters.region,
    sort: filters.tri,
  });
  // Un filtre est-il actif ?
  const filtered = hasArticleFilters(filters);
  // Tri choisi explicitement (présent dans l'adresse propre), sinon « Par défaut ».
  const chosenSort = new URLSearchParams(href.split('?')[1] ?? '').get('tri') ?? '';
  return (
    <div className={`${container} space-y-8 py-8`}>
      <h1 className={pageTitle}>Articles</h1>
      {/* Filtres : formulaire GET, qui marche aussi sans JavaScript. */}
      <search>
        {/* La clé change avec l'adresse : après « Réinitialiser » ou un lien de pagination,
            React recrée le formulaire, et les champs reprennent les valeurs de l'adresse. */}
        <form
          key={href}
          action="/articles"
          method="get"
          className="grid gap-4 rounded bg-papier p-4 md:grid-cols-2 lg:grid-cols-4"
        >
          <div className="md:col-span-2 lg:col-span-4">
            <label htmlFor="filtre-q" className={labelClass}>
              Rechercher
            </label>
            <input
              id="filtre-q"
              name="q"
              type="search"
              defaultValue={filters.q ?? ''}
              // Même limite que l'API : le navigateur prévient avant l'envoi.
              minLength={2}
              maxLength={100}
              aria-describedby="filtre-q-aide"
              className={inputClass}
            />
            <p id="filtre-q-aide" className="mt-1 text-sm text-encre-douce">
              Au moins deux caractères, dans le titre ou le texte des articles.
            </p>
          </div>
          <div>
            <label htmlFor="filtre-categorie" className={labelClass}>
              Rubrique
            </label>
            <select
              id="filtre-categorie"
              name="categorie"
              defaultValue={filters.categorie ?? ''}
              className={inputClass}
            >
              <option value="">Toutes</option>
              {categories.map((category) => (
                <option key={category.id} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filtre-region" className={labelClass}>
              Région
            </label>
            <select
              id="filtre-region"
              name="region"
              defaultValue={filters.region ?? ''}
              className={inputClass}
            >
              <option value="">Toutes</option>
              {regions.map((region) => (
                <option key={region.id} value={region.slug}>
                  {region.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filtre-tri" className={labelClass}>
              Trier par
            </label>
            <select id="filtre-tri" name="tri" defaultValue={chosenSort} className={inputClass}>
              {/* Par défaut : pertinence pendant une recherche, sinon les plus récents. */}
              <option value="">Par défaut</option>
              {ARTICLE_SORTS.map((sort) => (
                <option key={sort.value} value={sort.value}>
                  {sort.label}
                </option>
              ))}
            </select>
          </div>
          {/* Boutons : appliquer, et tout effacer quand un filtre est actif. */}
          <div className="flex flex-wrap items-end gap-3">
            <button type="submit" className={primaryButton}>
              Filtrer
            </button>
            {filtered ? (
              <Link href="/articles" className={secondaryButton}>
                Réinitialiser les filtres
              </Link>
            ) : null}
          </div>
        </form>
      </search>
      {/* Résultats. */}
      <section aria-labelledby="resultats" className="space-y-4">
        <h2 id="resultats" className="text-xl font-bold text-encre">
          {articles.total === 0
            ? 'Aucun article'
            : `${articles.total} article${articles.total > 1 ? 's' : ''}`}
          {articles.pageCount > 1 ? (
            <span className="font-normal text-encre-douce">
              {' '}
              · page {Math.min(filters.page, articles.pageCount)} sur {articles.pageCount}
            </span>
          ) : null}
        </h2>
        {articles.items.length > 0 ? (
          <ArticleGrid articles={articles.items} />
        ) : articles.total > 0 ? (
          // Numéro de page trop grand (adresse modifiée à la main, ou articles retirés).
          <p>
            Cette page n’existe pas.{' '}
            <Link href={articlesHref({ ...filters, page: 1 })} className={linkClass}>
              Revenir à la première page
            </Link>
          </p>
        ) : (
          <p>
            Aucun article ne correspond à ces critères.
            {filtered ? (
              <>
                {' '}
                <Link href="/articles" className={linkClass}>
                  Voir tous les articles
                </Link>
              </>
            ) : null}
          </p>
        )}
        <Pagination
          page={filters.page}
          pageCount={articles.pageCount}
          hrefFor={(page) => articlesHref({ ...filters, page })}
        />
      </section>
    </div>
  );
}
