// Redirections des anciennes adresses du site vers les nouvelles pages. Le site public les
// consulte quand une adresse ne correspond à aucune de ses pages.

// Types des métadonnées.
import type { Metadata } from 'next';
// Schéma de pagination et vérification des permissions.
import { can, paginationSchema } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { ListPagination } from '../../../components/list-pagination';
import { RedirectDeleteButton } from '../../../components/redirect-delete-button';
import { RedirectForm } from '../../../components/redirect-form';
// Libellés et acteur.
import { formatDateTime, toActor } from '../../../lib/labels';
// Page dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { Page, RedirectRule } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Redirections' };

// Page.
export default async function RedirectsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Personne connectée, qui doit pouvoir gérer les redirections.
  const me = await requireActor();
  if (!can(toActor(me), 'redirect:manage')) return <AccessDenied permission="redirect:manage" />;
  // Page demandée.
  const page = readParam(paginationSchema.shape.page, (await searchParams)['page']) ?? 1;
  // Redirections, par ancienne adresse.
  const result = await serverApi<Page<RedirectRule>>('/admin/redirects', { page, pageSize: 50 });

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Redirections</h1>
      <p className="mt-2 mb-6 text-encre-douce">
        Les anciennes adresses du site (liens partagés, moteurs de recherche) continuent de mener au
        bon contenu.
      </p>
      <RedirectForm />
      {/* Liste. */}
      <p role="status" className="mt-8 text-encre-douce">
        {result.total === 0
          ? 'Aucune redirection pour l’instant.'
          : `${result.total} redirection${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Redirections, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Ancienne adresse
              </th>
              <th scope="col" className="py-2 pr-3">
                Nouvelle adresse
              </th>
              <th scope="col" className="py-2 pr-3">
                Type
              </th>
              <th scope="col" className="py-2 pr-3">
                Créée le
              </th>
              <th scope="col" className="py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((rule) => (
              <tr key={rule.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3 break-all">
                  <code>{rule.fromPath}</code>
                </td>
                <td className="py-2 pr-3 break-all">
                  <code>{rule.toPath}</code>
                </td>
                <td className="py-2 pr-3">{rule.permanent ? 'Définitive' : 'Temporaire'}</td>
                <td className="py-2 pr-3">{formatDateTime(rule.createdAt)}</td>
                <td className="py-2">
                  <RedirectDeleteButton rule={rule} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(target) => listHref('/redirections', { page: target })}
      />
    </main>
  );
}
