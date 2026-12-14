// Lettre d'information : écrire un numéro, l'envoyer à tous les abonnés confirmés, puis suivre
// son envoi. L'API ne bloque pas pendant l'envoi : la file de tâches envoie les courriels par
// paquets de 50 et réessaie plus tard une adresse en échec. La page se relit d'elle-même tant
// qu'un envoi est en cours.

// Types des métadonnées.
import type { Metadata } from 'next';
// Schéma de pagination et vérification des permissions.
import { can, paginationSchema } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { AutoRefresh } from '../../../components/auto-refresh';
import { ListPagination } from '../../../components/list-pagination';
import { NewsletterIssueForm } from '../../../components/newsletter-issue-form';
// Libellés et acteur.
import { formatDateTime, ISSUE_STATUS_LABELS, toActor } from '../../../lib/labels';
// Page dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { NewsletterIssue, Page } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Lettre d’information' };

// Page.
export default async function NewsletterPage({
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
  // Numéros envoyés et nombre d'abonnés confirmés.
  const [result, audience] = await Promise.all([
    serverApi<Page<NewsletterIssue>>('/admin/newsletter/issues', { page, pageSize: 20 }),
    serverApi<{ confirmed: number }>('/admin/newsletter/audience'),
  ]);
  // Un envoi en cours : la page se relit toute seule.
  const running = result.items.some(
    (issue) => issue.status === 'PREPARATION' || issue.status === 'EN_COURS',
  );

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Lettre d’information</h1>
      <p className="mt-2 mb-6 text-encre-douce">
        {audience.confirmed === 0
          ? 'Aucun abonné confirmé pour l’instant.'
          : `${audience.confirmed} abonné${audience.confirmed > 1 ? 's' : ''} confirmé${audience.confirmed > 1 ? 's' : ''} recevr${audience.confirmed > 1 ? 'ont' : 'a'} le prochain numéro.`}
      </p>
      <NewsletterIssueForm confirmed={audience.confirmed} />
      {running && <AutoRefresh intervalMs={5000} />}
      {/* Numéros envoyés. */}
      <h2 className="mt-10 text-xl font-bold">Numéros envoyés</h2>
      <p role="status" className="mt-2 text-encre-douce">
        {result.total === 0
          ? 'Aucun numéro envoyé pour l’instant.'
          : `${result.total} numéro${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Numéros envoyés, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Objet
              </th>
              <th scope="col" className="py-2 pr-3">
                Envoi
              </th>
              <th scope="col" className="py-2 pr-3">
                Courriels
              </th>
              <th scope="col" className="py-2">
                Créé
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((issue) => (
              <tr key={issue.id} className="border-b border-encre-douce/20 align-top">
                <td className="py-2 pr-3">{issue.subject}</td>
                <td className="py-2 pr-3">{ISSUE_STATUS_LABELS[issue.status]}</td>
                <td className="py-2 pr-3">
                  {issue.recipientCount === null ? (
                    '—'
                  ) : (
                    <>
                      {issue.sent} envoyé{issue.sent > 1 ? 's' : ''} sur {issue.recipientCount}
                      {issue.pending > 0 && (
                        <span className="block text-sm text-encre-douce">
                          {issue.pending} en attente d’un nouvel essai
                        </span>
                      )}
                      {issue.failed > 0 && (
                        <span className="block text-sm font-semibold text-rouge-700">
                          {issue.failed} en échec (voir la file de tâches)
                        </span>
                      )}
                    </>
                  )}
                </td>
                <td className="py-2">
                  {formatDateTime(issue.createdAt)}
                  <span className="block text-sm text-encre-douce">par {issue.createdBy}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(target) => listHref('/lettre', { page: target })}
      />
    </main>
  );
}
