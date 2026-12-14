// Journal d'audit, en lecture seule : qui a fait quoi, sur quel élément, et quand.
// Filtres : famille d'actions, type d'élément, auteur et élément précis. Les deux derniers
// s'ajoutent en cliquant sur un nom ou un élément dans le tableau.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Schéma des filtres de l'API et vérification des permissions.
import { auditQuerySchema, can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { ListPagination } from '../../../components/list-pagination';
import {
  inputClass,
  labelClass,
  linkClass,
  primaryButton,
  secondaryButton,
} from '../../../components/styles';
// Libellés et acteur.
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  formatDateTime,
  toActor,
} from '../../../lib/labels';
// Filtres dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Page d'un élément du journal.
import { entityHref } from '../../../lib/navigation';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AuditEntry, Page } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Journal d’audit' };

// Champs du schéma de l'API, vérifiés un à un.
const shape = auditQuerySchema.shape;

// Page.
export default async function AuditPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Personne connectée, qui doit pouvoir lire le journal.
  const me = await requireActor();
  if (!can(toActor(me), 'audit:read')) return <AccessDenied permission="audit:read" />;
  // Filtres lus dans l'adresse.
  const params = await searchParams;
  const filters = {
    action: readParam(shape.action, params['action']),
    entityType: readParam(shape.entityType, params['entityType']),
    actorId: readParam(shape.actorId, params['actorId']),
    entityId: readParam(shape.entityId, params['entityId']),
    page: readParam(shape.page, params['page']) ?? 1,
  };
  // Page de résultats, de la plus récente à la plus ancienne.
  const result = await serverApi<Page<AuditEntry>>('/admin/audit-logs', {
    ...filters,
    pageSize: 50,
  });

  return (
    <main id="contenu" className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Journal d’audit</h1>
      <p className="mt-2 text-encre-douce">
        Chaque action importante du back-office et de l’API y est notée. Le journal ne se modifie
        pas.
      </p>
      {/* Filtres. Auteur et élément précis restent dans des champs cachés. */}
      <form
        method="get"
        action="/journal"
        role="search"
        aria-label="Filtrer le journal"
        className="mt-6 grid gap-4 rounded border border-encre-douce/30 bg-papier p-4 md:grid-cols-3"
      >
        <div>
          <label htmlFor="action" className={labelClass}>
            Famille d’actions
          </label>
          <select
            id="action"
            name="action"
            defaultValue={filters.action ?? ''}
            className={inputClass}
          >
            <option value="">Toutes les actions</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([prefix, label]) => (
              <option key={prefix} value={`${prefix}.`}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="entityType" className={labelClass}>
            Type d’élément
          </label>
          <select
            id="entityType"
            name="entityType"
            defaultValue={filters.entityType ?? ''}
            className={inputClass}
          >
            <option value="">Tous les éléments</option>
            {Object.entries(AUDIT_ENTITY_LABELS).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {filters.actorId && <input type="hidden" name="actorId" value={filters.actorId} />}
        {filters.entityId && <input type="hidden" name="entityId" value={filters.entityId} />}
        <div className="flex items-end gap-3">
          <button type="submit" className={primaryButton}>
            Filtrer
          </button>
          <Link href="/journal" className={secondaryButton}>
            Réinitialiser
          </Link>
        </div>
      </form>
      {/* Filtres posés par un clic dans le tableau. */}
      {(filters.actorId || filters.entityId) && (
        <p className="mt-4">
          {filters.actorId && 'Actions d’une seule personne. '}
          {filters.entityId && 'Actions sur un seul élément. '}
          <Link
            href={listHref('/journal', {
              action: filters.action,
              entityType: filters.entityType,
            })}
            className={linkClass}
          >
            Retirer ce filtre
          </Link>
        </p>
      )}
      {/* Résultats. */}
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucune entrée ne correspond.'
          : `${result.total} entrée${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">Journal d’audit, page {result.page}</caption>
            <thead>
              <tr className="border-b border-encre-douce/40">
                <th scope="col" className="py-2 pr-3">
                  Date
                </th>
                <th scope="col" className="py-2 pr-3">
                  Auteur
                </th>
                <th scope="col" className="py-2 pr-3">
                  Action
                </th>
                <th scope="col" className="py-2 pr-3">
                  Élément
                </th>
                <th scope="col" className="py-2">
                  Détails
                </th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((entry) => {
                // Lien vers la page de l'élément, s'il en a une.
                const href = entityHref(entry);
                return (
                  <tr key={entry.id} className="border-b border-encre-douce/20 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="py-2 pr-3">
                      {/* Un nom filtre le journal sur cette personne. */}
                      {entry.actorId ? (
                        <Link
                          href={listHref('/journal', { actorId: entry.actorId })}
                          className={linkClass}
                        >
                          {entry.actor?.displayName ?? 'Compte supprimé'}
                        </Link>
                      ) : (
                        'Tâche automatique'
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <code>{entry.action}</code>
                    </td>
                    <td className="py-2 pr-3">
                      {AUDIT_ENTITY_LABELS[entry.entityType] ?? entry.entityType}
                      {entry.entityId && (
                        <span className="block">
                          <Link
                            href={listHref('/journal', { entityId: entry.entityId })}
                            className={linkClass}
                          >
                            Historique{' '}
                            <span className="sr-only">
                              de cet élément ({entry.entityId.slice(0, 8)})
                            </span>
                          </Link>
                          {href && (
                            <>
                              {' · '}
                              <Link href={href} className={linkClass}>
                                Ouvrir <span className="sr-only">cet élément</span>
                              </Link>
                            </>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="py-2">
                      {/* Détails techniques repliés, pour garder le tableau lisible. */}
                      {entry.details ? (
                        <details>
                          <summary className="cursor-pointer">Voir</summary>
                          <pre className="mt-1 max-w-md overflow-x-auto text-xs whitespace-pre-wrap">
                            {JSON.stringify(entry.details, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        '—'
                      )}
                      {entry.ip && (
                        <span className="mt-1 block text-encre-douce">IP {entry.ip}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => listHref('/journal', { ...filters, page })}
      />
    </main>
  );
}
