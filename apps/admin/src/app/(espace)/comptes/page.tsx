// Liste des comptes du back-office, avec une recherche par nom ou adresse, et des filtres par
// rôle et par statut. Lire la liste demande user:read ; créer un compte demande user:manage.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Schéma des filtres de l'API, rôles et vérification des permissions.
import { can, ROLES, userQuerySchema } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { ListPagination } from '../../../components/list-pagination';
import {
  inputClass,
  labelClass,
  linkClass,
  primaryButton,
  secondaryButton,
  successClass,
} from '../../../components/styles';
// Libellés et acteur.
import { formatDateTime, toActor, USER_STATUS_LABELS } from '../../../lib/labels';
// Filtres dans l'adresse.
import { listHref, readParam, type SearchParams } from '../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AdminUser, Page, UserStatus } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Comptes' };

// Champs du schéma de l'API, vérifiés un à un.
const shape = userQuerySchema.shape;

// Page.
export default async function UsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  // Personne connectée, qui doit pouvoir lire les comptes.
  const me = await requireActor();
  const actor = toActor(me);
  if (!can(actor, 'user:read')) return <AccessDenied permission="user:read" />;
  // Filtres lus dans l'adresse.
  const params = await searchParams;
  const filters = {
    q: readParam(shape.q, params['q']),
    role: readParam(shape.role.unwrap(), params['role']),
    statut: readParam(shape.status.unwrap(), params['statut']),
    page: readParam(shape.page, params['page']) ?? 1,
  };
  // Page de résultats, par nom.
  const result = await serverApi<Page<AdminUser>>('/admin/users', {
    q: filters.q,
    role: filters.role,
    status: filters.statut,
    page: filters.page,
    pageSize: 20,
  });
  // Retour après une suppression.
  const deleted = params['supprime'] === '1';

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-encre">Comptes</h1>
        <div className="flex flex-wrap gap-3">
          <Link href="/comptes/roles" className={secondaryButton}>
            Rôles et permissions
          </Link>
          {can(actor, 'user:manage') && (
            <Link href="/comptes/nouveau" className={primaryButton}>
              Nouveau compte
            </Link>
          )}
        </div>
      </div>
      {deleted && (
        <p role="status" className={`mt-4 ${successClass}`}>
          Compte supprimé.
        </p>
      )}
      {/* Filtres. */}
      <form
        method="get"
        action="/comptes"
        role="search"
        aria-label="Rechercher des comptes"
        className="mt-6 grid gap-4 rounded border border-encre-douce/30 bg-papier p-4 md:grid-cols-3"
      >
        <div>
          <label htmlFor="q" className={labelClass}>
            Nom ou adresse
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={filters.q ?? ''}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="role" className={labelClass}>
            Rôle
          </label>
          <select id="role" name="role" defaultValue={filters.role ?? ''} className={inputClass}>
            <option value="">Tous les rôles</option>
            {ROLES.map((role) => (
              <option key={role.code} value={role.code}>
                {role.label}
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
            {(Object.keys(USER_STATUS_LABELS) as UserStatus[]).map((status) => (
              <option key={status} value={status}>
                {USER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-3 md:col-span-3 md:justify-end">
          <button type="submit" className={primaryButton}>
            Rechercher
          </button>
          <Link href="/comptes" className={secondaryButton}>
            Réinitialiser
          </Link>
        </div>
      </form>
      {/* Résultats. */}
      <p role="status" className="mt-6 text-encre-douce">
        {result.total === 0
          ? 'Aucun compte ne correspond.'
          : `${result.total} compte${result.total > 1 ? 's' : ''}`}
      </p>
      {result.items.length > 0 && (
        <table className="mt-3 w-full border-collapse text-left">
          <caption className="sr-only">Comptes, page {result.page}</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Nom
              </th>
              <th scope="col" className="py-2 pr-3">
                Rôle
              </th>
              <th scope="col" className="py-2 pr-3">
                Statut
              </th>
              <th scope="col" className="py-2">
                Dernière connexion
              </th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((user) => (
              <tr key={user.id} className="border-b border-encre-douce/20">
                <td className="py-2 pr-3">
                  <Link href={`/comptes/${user.id}`} className={linkClass}>
                    {user.displayName}
                  </Link>
                  <span className="block text-sm text-encre-douce">{user.email}</span>
                </td>
                <td className="py-2 pr-3">{user.role.label}</td>
                <td className="py-2 pr-3">{USER_STATUS_LABELS[user.status]}</td>
                <td className="py-2">
                  {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Jamais'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ListPagination
        page={result.page}
        pageCount={result.pageCount}
        hrefFor={(page) => listHref('/comptes', { ...filters, page })}
      />
    </main>
  );
}
