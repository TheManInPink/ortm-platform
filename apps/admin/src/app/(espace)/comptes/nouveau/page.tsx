// Création d'un compte, par invitation.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Règles des permissions et des rangs.
import { can, canManageRank, forbiddenGrants } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { linkClass } from '../../../../components/styles';
import { UserCreateForm } from '../../../../components/user-create-form';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Forme des rôles.
import type { RoleInfo } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Nouveau compte' };

// Page.
export default async function NewUserPage() {
  // Personne connectée, qui doit pouvoir gérer les comptes.
  const me = await requireActor();
  const actor = toActor(me);
  if (!can(actor, 'user:manage')) return <AccessDenied permission="user:manage" />;
  // Rôles proposés : ceux que l'API accepterait (attribuable, rang inférieur, aucune
  // permission que la personne connectée n'a pas).
  const roles = (await serverApi<RoleInfo[]>('/admin/roles')).filter(
    (role) =>
      role.assignable &&
      canManageRank(actor, role.rank) &&
      forbiddenGrants(actor, role.permissions).length === 0,
  );
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/comptes" className={linkClass}>
          ← Comptes
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">Nouveau compte</h1>
      <p className="mt-2 mb-8 text-encre-douce">
        La personne reçoit un lien d’activation valable 72 heures. Elle choisit elle-même son mot de
        passe.
      </p>
      <UserCreateForm roles={roles} />
    </main>
  );
}
