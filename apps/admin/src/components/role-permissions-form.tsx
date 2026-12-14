'use client';
// Permissions d'un rôle, modifiables par qui a role:manage (le Super-Admin dans la pratique).
// Les limites sont celles de l'API :
// - le rôle doit être de rang inférieur au sien (le rôle Super-Admin n'est jamais modifiable) ;
// - role:manage ne peut être donné à aucun autre rôle ;
// - on ne donne pas une permission qu'on n'a pas.

// Outils React.
import { useState, type FormEvent } from 'react';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Types des permissions.
import type { PermissionCode } from '@ortm/domain';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Formes des données.
import type { PermissionInfo, RoleInfo } from '../lib/types';
// Styles communs.
import { alertClass, primaryButton, successClass } from './styles';

// Propriétés.
interface RolePermissionsFormProps {
  // Rôle concerné.
  role: RoleInfo;
  // Catalogue des permissions.
  catalog: PermissionInfo[];
  // Permissions de la personne connectée.
  ownPermissions: PermissionCode[];
}

// Formulaire.
export function RolePermissionsForm({ role, catalog, ownPermissions }: RolePermissionsFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Permissions cochées.
  const [selected, setSelected] = useState(() => new Set(role.permissions));
  // Envoi en cours et messages.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Permissions de la personne connectée.
  const own = new Set(ownPermissions);
  // Identifiant du titre du formulaire.
  const titleId = `role-${role.code}-titre`;

  // Coche ou décoche une permission.
  const toggle = (code: PermissionCode, checked: boolean) => {
    setSaved(false);
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(code);
      else next.delete(code);
      return next;
    });
  };

  // Envoi de la liste entière.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);
    setSaved(false);
    setBusy(true);
    try {
      // L'API renvoie tous les rôles à jour.
      const roles = await bff<RoleInfo[]>(`/bff/api/admin/roles/${role.code}/permissions`, {
        method: 'PUT',
        json: { permissions: [...selected] },
      });
      // On repart de la version enregistrée de ce rôle.
      const updated = roles.find((item) => item.code === role.code);
      if (updated) setSelected(new Set(updated.permissions));
      setSaved(true);
      router.refresh();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" onSubmit={submit} aria-labelledby={titleId} className="space-y-3">
      <h3 id={titleId} className="text-lg font-bold">
        {role.label}
      </h3>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Permissions du rôle enregistrées.
        </p>
      )}
      <ul className="grid gap-2 md:grid-cols-2">
        {catalog.map((permission) => {
          // role:manage reste au Super-Admin, et on ne touche pas à ce qu'on n'a pas.
          const locked = permission.code === 'role:manage' || !own.has(permission.code);
          const boxId = `role-${role.code}-${permission.code}`;
          return (
            <li key={permission.code}>
              <label htmlFor={boxId} className="flex items-start gap-2">
                <input
                  id={boxId}
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(permission.code)}
                  disabled={locked}
                  onChange={(event) => toggle(permission.code, event.target.checked)}
                />
                <span>{permission.label}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <button type="submit" disabled={!hydrated || busy} className={primaryButton}>
        {busy ? 'Enregistrement…' : `Enregistrer le rôle ${role.label}`}
      </button>
    </form>
  );
}
