// Liste des articles, filtrable. Un journaliste ne voit que les siens : c'est l'API qui
// applique cette règle, pas cette page.
// Les filtres forment un simple formulaire GET : ils marchent même sans JavaScript, et ils
// restent dans l'adresse de la page.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Statuts et vérification des permissions.
import { can, EDITORIAL_STATUSES } from '@ortm/domain';
// Pastille de statut.
import { StatusBadge } from '../../../components/status-badge';
// Styles communs.
import {
  inputClass,
  labelClass,
  linkClass,
  primaryButton,
  secondaryButton,
  successClass,
} from '../../../components/styles';
// Filtres de la liste.
import {
  filtersHref,
  readFilters,
  SORT_LABELS,
  toApiQuery,
  type ArticleSort,
} from '../../../lib/article-filters';
// Libellés et acteur.
import { formatDateTime, STATUS_LABELS, toActor } from '../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AdminArticle, Page } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Articles' };

// Propriétés reçues de Next.js.
interface ArticlesPageProps {
  // Paramètres d'URL : q, statut, mes, tri, page (et supprime après une suppression).
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Page.
export default async function ArticlesPage({ searchParams }: ArticlesPageProps) {
  // Personne connectée.
  const me = await requireActor();
  // Filtres lus dans l'adresse.
  const params = await searchParams;
  const filters = readFilters(params);
  // Page de résultats.
  const result = await serverApi<Page<AdminArticle>>('/admin/articles', toApiQuery(filters));
  // Le bouton de création n'apparaît que pour qui peut rédiger.
  const canCreate = can(toActor(me), 'article:create');

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-encre">Articles</h1>
        {canCreate && (
          <Link href="/articles/nouveau" className={primaryButton}>
            Nouvel article
          </Link>
        )}
      </div>
      {/* Confirmation après une suppression. */}
      {params['supprime'] === '1' && (
        <p role="status" className={`mt-4 ${successClass}`}>
          L’article a été supprimé.
        </p>
      )}
      {/* Filtres. */}
      <form
        method="get"
        action="/articles"
        role="search"
        aria-label="Filtrer les articles"
        className="mt-6 grid gap-4 rounded border border-encre-douce/30 bg-papier p-4 md:grid-cols-4"
      >
        <div className="md:col-span-2">
          <label htmlFor="q" className={labelClass}>
            Recherche
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={filters.q}
            placeholder="Mots du titre ou du texte"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="statut" className={labelClass}>
            Statut
          </label>
          <select id="statut" name="statut" defaultValue={filters.statut} className={inputClass}>
            <option value="">Tous les statuts</option>
            {EDITORIAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tri" className={labelClass}>
            Trier par
          </label>
          <select id="tri" name="tri" defaultValue={filters.tri} className={inputClass}>
            {(Object.keys(SORT_LABELS) as ArticleSort[]).map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 md:col-span-2">
          <input type="checkbox" name="mes" value="1" defaultChecked={filters.mes} />
          Seulement mes articles
        </label>
        <div className="flex gap-3 md:col-span-2 md:justify-end">
          <button type="submit" className={primaryButton}>
            Filtrer
          </button>
          <Link href="/articles" className={secondaryButton}>
            Réinitialiser
          </Link>
        </div>
      </form>
      {/* Résultats. */}
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucun article ne correspond.'
          : `${result.total} article${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Articles, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Titre
              </th>
              <th scope="col" className="py-2 pr-3">
                Statut
              </th>
              <th scope="col" className="py-2 pr-3">
                Auteur
              </th>
              <th scope="col" className="py-2">
                Modifié le
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((article) => (
              <tr key={article.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3">
                  <Link href={`/articles/${article.id}`} className={linkClass}>
                    {article.title}
                  </Link>
                </td>
                <td className="py-2 pr-3">
                  <StatusBadge status={article.status} />
                </td>
                <td className="py-2 pr-3">{article.authorName}</td>
                <td className="py-2">{formatDateTime(article.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {/* Pagination. */}
      {result.pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-6 flex items-center gap-4">
          {result.page > 1 && (
            <Link href={filtersHref(filters, result.page - 1)} className={linkClass}>
              Page précédente
            </Link>
          )}
          <span>
            Page {result.page} sur {result.pageCount}
          </span>
          {result.page < result.pageCount && (
            <Link href={filtersHref(filters, result.page + 1)} className={linkClass}>
              Page suivante
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
