// Documents de la Direction (appels d'offres, tarifs, biographies des anciens directeurs
// généraux), brouillons compris, filtrés par type et par statut.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Schéma des filtres de l'API, types de documents et vérification des permissions.
import { adminDocumentQuerySchema, can, DOCUMENT_TYPES } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { ListPagination } from '../../../components/list-pagination';
import { PublicationBadge } from '../../../components/publication-badge';
import {
  inputClass,
  labelClass,
  linkClass,
  primaryButton,
  secondaryButton,
} from '../../../components/styles';
// Libellés et acteur.
import {
  DOCUMENT_TYPE_LABELS,
  formatDateTime,
  PUBLICATION_STATUS_LABELS,
  toActor,
} from '../../../lib/labels';
// Filtres dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AdminDocument, Page, PublicationStatus } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Documents de la Direction' };

// Champs du schéma de l'API, vérifiés un à un.
const shape = adminDocumentQuerySchema.shape;

// Page.
export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Personne connectée, qui doit pouvoir gérer les documents.
  const me = await requireActor();
  if (!can(toActor(me), 'document:manage')) return <AccessDenied permission="document:manage" />;
  // Filtres lus dans l'adresse.
  const params = await searchParams;
  const filters = {
    type: readParam(shape.type, params['type']),
    statut: readParam(shape.status, params['statut']),
    page: readParam(shape.page, params['page']) ?? 1,
  };
  // Page de résultats.
  const result = await serverApi<Page<AdminDocument>>('/admin/documents', {
    type: filters.type,
    status: filters.statut,
    page: filters.page,
    pageSize: 20,
  });

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-encre">Documents de la Direction</h1>
        <Link href="/direction/nouveau" className={primaryButton}>
          Nouveau document
        </Link>
      </div>
      {/* Filtres. */}
      <form
        method="get"
        action="/direction"
        role="search"
        aria-label="Filtrer les documents"
        className="mt-6 grid gap-4 rounded border border-encre-douce/30 bg-papier p-4 md:grid-cols-3"
      >
        <div>
          <label htmlFor="type" className={labelClass}>
            Type
          </label>
          <select id="type" name="type" defaultValue={filters.type ?? ''} className={inputClass}>
            <option value="">Tous les types</option>
            {DOCUMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {DOCUMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="statut" className={labelClass}>
            Statut
          </label>
          <select
            id="statut"
            name="statut"
            defaultValue={filters.statut ?? ''}
            className={inputClass}
          >
            <option value="">Tous les statuts</option>
            {(Object.keys(PUBLICATION_STATUS_LABELS) as PublicationStatus[]).map((status) => (
              <option key={status} value={status}>
                {PUBLICATION_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-3">
          <button type="submit" className={primaryButton}>
            Filtrer
          </button>
          <Link href="/direction" className={secondaryButton}>
            Réinitialiser
          </Link>
        </div>
      </form>
      {/* Résultats. */}
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucun document ne correspond.'
          : `${result.total} document${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Documents de la Direction, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Titre
              </th>
              <th scope="col" className="py-2 pr-3">
                Type
              </th>
              <th scope="col" className="py-2 pr-3">
                Statut
              </th>
              <th scope="col" className="py-2">
                Modifié le
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((document) => (
              <tr key={document.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3">
                  <Link href={`/direction/${document.id}`} className={linkClass}>
                    {document.title}
                  </Link>
                </td>
                <td className="py-2 pr-3">{DOCUMENT_TYPE_LABELS[document.type]}</td>
                <td className="py-2 pr-3">
                  <PublicationBadge status={document.status} />
                </td>
                <td className="py-2">{formatDateTime(document.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => listHref('/direction', { ...filters, page })}
      />
    </main>
  );
}
