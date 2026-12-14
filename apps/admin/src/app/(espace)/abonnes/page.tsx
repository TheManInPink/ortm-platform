// Abonnés à la lettre d'information, en lecture seule. L'inscription se fait sur le site public
// avec un double consentement : la case cochée, puis le lien reçu par courriel. Une adresse
// reste « en attente » tant que ce lien n'a pas été suivi.

// Types des métadonnées.
import type { Metadata } from 'next';
// Schéma de pagination et vérification des permissions.
import { can, paginationSchema } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { ListPagination } from '../../../components/list-pagination';
// Libellés et acteur.
import { formatDateTime, SUBSCRIBER_STATUS_LABELS, toActor } from '../../../lib/labels';
// Page dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { Page, Subscriber } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Abonnés' };

// Page.
export default async function SubscribersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Personne connectée, qui doit pouvoir gérer la lettre d'information.
  const me = await requireActor();
  if (!can(toActor(me), 'newsletter:manage'))
    return <AccessDenied permission="newsletter:manage" />;
  // Page demandée.
  const page = readParam(paginationSchema.shape.page, (await searchParams)['page']) ?? 1;
  // Abonnés, du plus récent au plus ancien.
  const result = await serverApi<Page<Subscriber>>('/admin/newsletter/subscribers', {
    page,
    pageSize: 50,
  });

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Abonnés à la lettre d’information</h1>
      <p className="mt-2 text-encre-douce">
        Une adresse n’est confirmée qu’après le clic sur le lien reçu par courriel.
      </p>
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucun abonné pour l’instant.'
          : `${result.total} adresse${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Abonnés, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Adresse
              </th>
              <th scope="col" className="py-2 pr-3">
                Statut
              </th>
              <th scope="col" className="py-2 pr-3">
                Inscription
              </th>
              <th scope="col" className="py-2">
                Confirmation
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((subscriber) => (
              <tr key={subscriber.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3 break-all">{subscriber.email}</td>
                <td className="py-2 pr-3">{SUBSCRIBER_STATUS_LABELS[subscriber.status]}</td>
                <td className="py-2 pr-3">{formatDateTime(subscriber.consentAt)}</td>
                <td className="py-2">
                  {subscriber.confirmedAt ? formatDateTime(subscriber.confirmedAt) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(target) => listHref('/abonnes', { page: target })}
      />
    </main>
  );
}
