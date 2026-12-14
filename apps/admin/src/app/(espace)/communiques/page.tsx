// Liste des communiqués du Conseil des ministres, brouillons compris, filtrée par jour, mois et
// année de la séance, et par statut. Les filtres forment un simple formulaire GET.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Schéma des filtres de l'API et vérification des permissions.
import { adminCommuniqueQuerySchema, can } from '@ortm/domain';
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
import { formatDateTime, formatDay, PUBLICATION_STATUS_LABELS, toActor } from '../../../lib/labels';
// Filtres dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AdminCommunique, Page, PublicationStatus } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Communiqués' };

// Champs du schéma de l'API, vérifiés un à un.
const shape = adminCommuniqueQuerySchema.shape;
// Noms des mois.
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

// Page.
export default async function CommuniquesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Personne connectée, qui doit pouvoir gérer les communiqués.
  const me = await requireActor();
  if (!can(toActor(me), 'communique:manage'))
    return <AccessDenied permission="communique:manage" />;
  // Filtres lus dans l'adresse, vérifiés par le schéma de l'API.
  const params = await searchParams;
  const filters = {
    jour: readParam(shape.day, params['jour']),
    mois: readParam(shape.month, params['mois']),
    annee: readParam(shape.year, params['annee']),
    statut: readParam(shape.status, params['statut']),
    page: readParam(shape.page, params['page']) ?? 1,
  };
  // Page de résultats.
  const result = await serverApi<Page<AdminCommunique>>('/admin/communiques', {
    day: filters.jour,
    month: filters.mois,
    year: filters.annee,
    status: filters.statut,
    page: filters.page,
    pageSize: 20,
  });

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-encre">Communiqués du Conseil des ministres</h1>
        <Link href="/communiques/nouveau" className={primaryButton}>
          Nouveau communiqué
        </Link>
      </div>
      {/* Filtres. */}
      <form
        method="get"
        action="/communiques"
        role="search"
        aria-label="Filtrer les communiqués"
        className="mt-6 grid gap-4 rounded border border-encre-douce/30 bg-papier p-4 md:grid-cols-4"
      >
        <div>
          <label htmlFor="jour" className={labelClass}>
            Jour
          </label>
          <select id="jour" name="jour" defaultValue={filters.jour ?? ''} className={inputClass}>
            <option value="">Tous les jours</option>
            {Array.from({ length: 31 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mois" className={labelClass}>
            Mois
          </label>
          <select id="mois" name="mois" defaultValue={filters.mois ?? ''} className={inputClass}>
            <option value="">Tous les mois</option>
            {MONTHS.map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="annee" className={labelClass}>
            Année
          </label>
          <input
            id="annee"
            name="annee"
            type="text"
            inputMode="numeric"
            defaultValue={filters.annee ?? ''}
            placeholder="2026"
            className={inputClass}
          />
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
        <div className="flex gap-3 md:col-span-4 md:justify-end">
          <button type="submit" className={primaryButton}>
            Filtrer
          </button>
          <Link href="/communiques" className={secondaryButton}>
            Réinitialiser
          </Link>
        </div>
      </form>
      {/* Résultats. */}
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucun communiqué ne correspond.'
          : `${result.total} communiqué${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Communiqués, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Titre
              </th>
              <th scope="col" className="py-2 pr-3">
                Séance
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
            {result.items.map((communique) => (
              <tr key={communique.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3">
                  <Link href={`/communiques/${communique.id}`} className={linkClass}>
                    {communique.title}
                  </Link>
                </td>
                <td className="py-2 pr-3">{formatDay(communique.sessionDate)}</td>
                <td className="py-2 pr-3">
                  <PublicationBadge status={communique.status} />
                </td>
                <td className="py-2">{formatDateTime(communique.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => listHref('/communiques', { ...filters, page })}
      />
    </main>
  );
}
