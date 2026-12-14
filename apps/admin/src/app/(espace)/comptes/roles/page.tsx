// Rôles et permissions. Tout compte qui peut lire les comptes voit le tableau des rôles.
// Avec role:manage (le Super-Admin), chaque rôle de rang inférieur devient modifiable, et le
// Super-Admin peut transférer son rôle à un autre compte.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Règles des permissions et des rangs.
import { can, canManageRank, PERMISSIONS } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { RolePermissionsForm } from '../../../../components/role-permissions-form';
import { linkClass } from '../../../../components/styles';
import { SuperAdminTransferForm } from '../../../../components/super-admin-transfer-form';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { AdminUser, Page, PermissionInfo, RoleInfo } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Rôles et permissions' };

// Page.
export default async function RolesPage() {
  // Personne connectée, qui doit pouvoir lire les comptes.
  const me = await requireActor();
  const actor = toActor(me);
  if (!can(actor, 'user:read')) return <AccessDenied permission="user:read" />;
  // Rôles (du plus élevé au plus faible) et catalogue.
  const [roles, catalog] = await Promise.all([
    serverApi<RoleInfo[]>('/admin/roles'),
    serverApi<PermissionInfo[]>('/admin/permissions'),
  ]);
  // Rôles modifiables par la personne connectée.
  const editable = can(actor, 'role:manage')
    ? roles.filter((role) => canManageRank(actor, role.rank))
    : [];
  // Destinataires possibles du transfert : comptes actifs protégés par la double
  // authentification (les 50 premiers par nom, bien assez pour l'ORTM).
  const candidates =
    me.role === 'SUPER_ADMIN'
      ? (await serverApi<Page<AdminUser>>('/admin/users', { status: 'ACTIF', pageSize: 50 })).items
          .filter((user) => user.mfaEnabled && user.id !== me.id)
          .map(({ id, displayName, email }) => ({ id, displayName, email }))
      : [];

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <p>
        <Link href="/comptes" className={linkClass}>
          ← Comptes
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">Rôles et permissions</h1>
      {/* Tableau de lecture : une ligne par permission, une colonne par rôle. */}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Permissions de chaque rôle</caption>
          <thead>
            <tr className="border-b border-encre-douce/40">
              <th scope="col" className="py-2 pr-3">
                Permission
              </th>
              {roles.map((role) => (
                <th key={role.code} scope="col" className="px-2 py-2 text-center">
                  {role.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {catalog.map((permission) => (
              <tr key={permission.code} className="border-b border-encre-douce/20">
                <th scope="row" className="py-2 pr-3 font-normal">
                  {PERMISSIONS[permission.code]}
                </th>
                {roles.map((role) => (
                  <td key={role.code} className="px-2 py-2 text-center">
                    {/* Signe pour les yeux, mot pour les lecteurs d'écran. */}
                    {role.permissions.includes(permission.code) ? (
                      <>
                        <span aria-hidden="true">✓</span>
                        <span className="sr-only">Oui</span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true" className="text-encre-douce">
                          –
                        </span>
                        <span className="sr-only">Non</span>
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Modification des rôles (Super-Admin). */}
      {editable.length > 0 && (
        <section aria-labelledby="modifier-titre" className="mt-12 space-y-10">
          <h2 id="modifier-titre" className="text-2xl font-bold">
            Modifier les rôles
          </h2>
          {editable.map((role) => (
            <RolePermissionsForm
              key={role.code}
              role={role}
              catalog={catalog}
              ownPermissions={me.permissions}
            />
          ))}
        </section>
      )}
      {/* Transfert du rôle de Super-Admin, réservé à son titulaire. */}
      {me.role === 'SUPER_ADMIN' && (
        <div className="mt-12 rounded border border-rouge-700 p-4">
          <SuperAdminTransferForm candidates={candidates} />
        </div>
      )}
    </main>
  );
}
