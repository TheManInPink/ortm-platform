// Fiche d'un compte : identité, rôle, statut, permissions individuelles et actions.
// Les formulaires n'apparaissent que si l'API les accepterait : un compte de rang égal ou
// supérieur (un autre Administrateur, le Super-Admin, ou soi-même) reste en lecture seule.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404 de Next.js.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Règles des permissions et des rangs.
import { can, canManageRank, forbiddenGrants } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { linkClass, successClass } from '../../../../components/styles';
import { UserActions } from '../../../../components/user-actions';
import { UserEditForm } from '../../../../components/user-edit-form';
import { UserGrantsForm } from '../../../../components/user-grants-form';
// Libellés et acteur.
import { formatDateTime, grantLabel, toActor, USER_STATUS_LABELS } from '../../../../lib/labels';
// Identifiant bien formé.
import { isUuid, type SearchParams } from '../../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { AdminUser, PermissionInfo, RoleInfo } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Compte' };

// Propriétés reçues de Next.js.
interface UserPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}

// Page.
export default async function UserPage({ params, searchParams }: UserPageProps) {
  // Identifiant mal formé : inutile d'appeler l'API.
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Personne connectée, qui doit pouvoir lire les comptes.
  const me = await requireActor();
  const actor = toActor(me);
  if (!can(actor, 'user:read')) return <AccessDenied permission="user:read" />;
  // Compte (404 s'il n'existe pas), rôles et catalogue des permissions.
  const [user, roles, catalog] = await Promise.all([
    serverApi<AdminUser>(`/admin/users/${id}`),
    serverApi<RoleInfo[]>('/admin/roles'),
    serverApi<PermissionInfo[]>('/admin/permissions'),
  ]);
  // Rang strictement inférieur : sinon, lecture seule.
  const manageable = canManageRank(actor, user.role.rank);
  // Ce que la personne connectée peut faire ici.
  const canEdit = manageable && can(actor, 'user:manage');
  const canGrant = manageable && can(actor, 'permission:grant');
  // Rôles proposés : le rôle actuel, puis ceux que l'API accepterait.
  const roleOptions = roles.filter(
    (role) =>
      role.code === user.role.code ||
      (role.assignable &&
        canManageRank(actor, role.rank) &&
        forbiddenGrants(actor, role.permissions).length === 0),
  );
  // Permissions déjà données par le rôle du compte.
  const rolePermissions = roles.find((role) => role.code === user.role.code)?.permissions ?? [];
  // Arrivée juste après l'invitation.
  const invited = (await searchParams)['invite'] === '1';

  return (
    <main id="contenu" className="mx-auto max-w-4xl px-4 py-12">
      <p>
        <Link href="/comptes" className={linkClass}>
          ← Comptes
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">{user.displayName}</h1>
      {invited && (
        <p role="status" className={`mt-4 ${successClass}`}>
          Compte créé. L’invitation est partie à {user.email}.
        </p>
      )}
      {/* Résumé du compte. */}
      <dl className="mt-6 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">Adresse</dt>
        <dd>{user.email}</dd>
        <dt className="font-semibold">Nom d’utilisateur</dt>
        <dd>{user.username}</dd>
        <dt className="font-semibold">Rôle</dt>
        <dd>{user.role.label}</dd>
        <dt className="font-semibold">Statut</dt>
        <dd>{USER_STATUS_LABELS[user.status]}</dd>
        <dt className="font-semibold">Double authentification</dt>
        <dd>{user.mfaEnabled ? 'Activée' : 'Pas encore activée'}</dd>
        <dt className="font-semibold">Dernière connexion</dt>
        <dd>{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Jamais'}</dd>
        <dt className="font-semibold">Permissions individuelles</dt>
        <dd>{user.grants.length === 0 ? 'Aucune' : user.grants.map(grantLabel).join(' ; ')}</dd>
      </dl>
      {/* Compte de rang égal ou supérieur : on explique pourquoi rien n'est modifiable. */}
      {!manageable && (
        <p className="mt-6 rounded border border-encre-douce/40 bg-fond p-3">
          {user.id === me.id
            ? 'C’est votre propre compte : modifiez-le depuis « Mon compte ».'
            : 'Ce compte est de rang égal ou supérieur au vôtre : vous ne pouvez pas le modifier.'}
        </p>
      )}
      {canEdit && (
        <div className="mt-10">
          <UserEditForm
            user={user}
            roles={roleOptions.map(({ code, label }) => ({ code, label }))}
          />
        </div>
      )}
      {canGrant && (
        <div className="mt-10">
          <UserGrantsForm
            user={user}
            catalog={catalog}
            rolePermissions={rolePermissions}
            ownPermissions={me.permissions}
          />
        </div>
      )}
      {canEdit && (
        <div className="mt-10">
          <UserActions user={user} />
        </div>
      )}
    </main>
  );
}
