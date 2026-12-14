'use client';
// Bouton qui supprime une redirection, après une confirmation. L'ancienne adresse renverra
// ensuite une page introuvable (404).

// Outils React.
import { useState } from 'react';
// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Forme d'une redirection.
import type { RedirectRule } from '../lib/types';
// Fenêtre de confirmation.
import { Dialog } from './dialog';
// Styles communs.
import { dangerButton, secondaryButton } from './styles';

// Propriétés.
interface RedirectDeleteButtonProps {
  // Redirection concernée.
  rule: RedirectRule;
}

// Composant.
export function RedirectDeleteButton({ rule }: RedirectDeleteButtonProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Fenêtre ouverte, envoi en cours et erreur.
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Suppression confirmée.
  const remove = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await bff(`/bff/api/admin/redirects/${rule.id}`, { method: 'DELETE' });
      // Fenêtre fermée et liste relue.
      setOpen(false);
      router.refresh();
    } catch (error) {
      // L'erreur reste dans la fenêtre.
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={!hydrated}
        onClick={() => setOpen(true)}
        className={secondaryButton}
      >
        Supprimer <span className="sr-only">la redirection de {rule.fromPath}</span>
      </button>
      <Dialog
        role="alertdialog"
        title="Supprimer cette redirection ?"
        open={open}
        onClose={() => setOpen(false)}
      >
        <p>
          <code>{rule.fromPath}</code> ne renverra plus vers <code>{rule.toPath}</code> : cette
          ancienne adresse affichera une page introuvable.
        </p>
        {problem && (
          <p role="alert" className="mt-4 font-semibold text-rouge-700">
            {problem}
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className={dangerButton}
          >
            {busy ? 'Suppression…' : 'Supprimer'}
          </button>
          <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>
            Retour
          </button>
        </div>
      </Dialog>
    </>
  );
}
