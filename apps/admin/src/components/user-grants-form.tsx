'use client';
// Permissions individuelles d'un compte, en plus de celles de son rôle. Chacune peut avoir une
// date de fin. Les limites sont celles de l'API :
// - on ne peut ni donner ni retirer une permission qu'on n'a pas soi-même (ELEVATION_INTERDITE) ;
// - ces cases-là sont donc désactivées, avec une explication.
// L'envoi remplace la liste entière (PUT).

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
import type { AdminUser, PermissionInfo } from '../lib/types';
// Styles communs.
import { alertClass, hintClass, primaryButton, successClass } from './styles';

// Une permission cochée et sa date de fin éventuelle (« 2026-12-31 », ou vide).
type Selection = Map<PermissionCode, string>;

// Date de fin envoyée à l'API : fin de journée à Bamako (UTC+0 toute l'année).
export function toExpiry(day: string): string | null {
  return day ? `${day}T23:59:59.000Z` : null;
}

// Jour affiché d'après une date ISO.
function toDay(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

// Sélection de départ d'après le compte.
function selectionOf(user: AdminUser): Selection {
  return new Map(user.grants.map((grant) => [grant.permissionCode, toDay(grant.expiresAt)]));
}

// Propriétés.
interface UserGrantsFormProps {
  // Compte concerné.
  user: AdminUser;
  // Catalogue des permissions.
  catalog: PermissionInfo[];
  // Permissions déjà données par le rôle du compte (inutile de les cocher).
  rolePermissions: PermissionCode[];
  // Permissions de la personne connectée : seules celles-là peuvent changer.
  ownPermissions: PermissionCode[];
}

// Formulaire.
export function UserGrantsForm({
  user,
  catalog,
  rolePermissions,
  ownPermissions,
}: UserGrantsFormProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Permissions cochées.
  const [selection, setSelection] = useState<Selection>(() => selectionOf(user));
  // Envoi en cours et messages.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Ensembles pour des recherches rapides.
  const own = new Set(ownPermissions);
  const fromRole = new Set(rolePermissions);

  // Coche ou décoche une permission.
  const toggle = (code: PermissionCode, checked: boolean) => {
    setSaved(false);
    setSelection((current) => {
      const next = new Map(current);
      if (checked) next.set(code, '');
      else next.delete(code);
      return next;
    });
  };

  // Change la date de fin d'une permission cochée.
  const setDay = (code: PermissionCode, day: string) => {
    setSaved(false);
    setSelection((current) => new Map(current).set(code, day));
  };

  // Envoi de la liste entière.
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);
    setSaved(false);
    setBusy(true);
    try {
      // Liste attendue par l'API.
      const grants = [...selection].map(([permission, day]) => ({
        permission,
        expiresAt: toExpiry(day),
      }));
      const updated = await bff<AdminUser>(`/bff/api/admin/users/${user.id}/permissions`, {
        method: 'PUT',
        json: { grants },
      });
      // La liste repart de la réponse de l'API.
      setSelection(selectionOf(updated));
      setSaved(true);
      router.refresh();
    } catch (error) {
      // Élévation interdite, rang insuffisant...
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" onSubmit={submit} aria-labelledby="permissions-titre" className="space-y-4">
      <h2 id="permissions-titre" className="text-xl font-bold">
        Permissions individuelles
      </h2>
      <p className={hintClass}>
        Elles s’ajoutent à celles du rôle. Vous ne pouvez donner ou retirer que les permissions que
        vous avez vous-même.
      </p>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {saved && (
        <p role="status" className={successClass}>
          Permissions enregistrées.
        </p>
      )}
      <ul className="divide-y divide-encre-douce/20 rounded border border-encre-douce/30">
        {catalog.map((permission) => {
          // État de la ligne.
          const checked = selection.has(permission.code);
          const locked = !own.has(permission.code);
          const inRole = fromRole.has(permission.code);
          // Identifiants des champs de la ligne.
          const boxId = `permission-${permission.code}`;
          const noteId = `${boxId}-note`;
          return (
            <li key={permission.code} className="flex flex-wrap items-center gap-4 p-3">
              <label htmlFor={boxId} className="flex flex-1 items-start gap-2">
                <input
                  id={boxId}
                  type="checkbox"
                  className="mt-1"
                  checked={checked}
                  disabled={locked}
                  aria-describedby={locked || inRole ? noteId : undefined}
                  onChange={(event) => toggle(permission.code, event.target.checked)}
                />
                <span>
                  {permission.label} <code className="text-sm">({permission.code})</code>
                </span>
              </label>
              {/* Pourquoi une case est désactivée, ou déjà inutile. */}
              {(locked || inRole) && (
                <p id={noteId} className="w-full text-sm text-encre-douce md:w-auto">
                  {locked ? 'Vous n’avez pas cette permission.' : 'Déjà donnée par le rôle.'}
                </p>
              )}
              {/* Date de fin, seulement pour une permission cochée. */}
              {checked && (
                <div className="flex items-center gap-2">
                  <label htmlFor={`${boxId}-fin`} className="text-sm">
                    Jusqu’au (facultatif)
                  </label>
                  <input
                    id={`${boxId}-fin`}
                    type="date"
                    value={selection.get(permission.code) ?? ''}
                    disabled={locked}
                    onChange={(event) => setDay(permission.code, event.target.value)}
                    className="rounded border border-encre-douce/50 bg-papier px-2 py-1 text-encre"
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button type="submit" disabled={!hydrated || busy} className={primaryButton}>
        {busy ? 'Enregistrement…' : 'Enregistrer les permissions'}
      </button>
    </form>
  );
}
