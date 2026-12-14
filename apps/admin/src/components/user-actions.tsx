'use client';
// Actions ponctuelles sur un compte : renvoyer l'invitation (compte pas encore activé) et
// supprimer le compte. La suppression est logique : le compte disparaît des listes et ses
// sessions sont fermées, mais son historique et ses signatures restent dans le journal.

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
// Forme du compte.
import type { AdminUser } from '../lib/types';
// Fenêtre de confirmation.
import { Dialog } from './dialog';
// Styles communs.
import { alertClass, dangerButton, secondaryButton, successClass } from './styles';

// Propriétés.
interface UserActionsProps {
  // Compte concerné.
  user: AdminUser;
}

// Composant.
export function UserActions({ user }: UserActionsProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Fenêtre de confirmation ouverte, envoi en cours et messages.
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Nouvelle invitation : l'ancien lien ne marche plus.
  const reinvite = async () => {
    setProblem(null);
    setNotice(null);
    setBusy(true);
    try {
      await bff(`/bff/api/admin/users/${user.id}/invitation`, { method: 'POST' });
      setNotice(`Nouvelle invitation envoyée à ${user.email}.`);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  // Suppression, après confirmation.
  const remove = async () => {
    setProblem(null);
    setNotice(null);
    setBusy(true);
    try {
      await bff(`/bff/api/admin/users/${user.id}`, { method: 'DELETE' });
      // Retour à la liste, avec un message.
      router.push('/comptes?supprime=1');
    } catch (error) {
      // La fenêtre se ferme et l'erreur s'affiche sur la page.
      setConfirming(false);
      setProblem(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="actions-titre" className="space-y-4">
      <h2 id="actions-titre" className="text-xl font-bold">
        Actions
      </h2>
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className={successClass}>
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {/* Le renvoi n'a de sens que pour un compte pas encore activé. */}
        {user.status === 'INVITE' && (
          <button
            type="button"
            disabled={!hydrated || busy}
            onClick={() => void reinvite()}
            className={secondaryButton}
          >
            Renvoyer l’invitation
          </button>
        )}
        <button
          type="button"
          disabled={!hydrated || busy}
          onClick={() => setConfirming(true)}
          className={dangerButton}
        >
          Supprimer le compte
        </button>
      </div>
      {/* Confirmation de la suppression. */}
      <Dialog
        role="alertdialog"
        title={`Supprimer le compte de ${user.displayName} ?`}
        open={confirming}
        onClose={() => setConfirming(false)}
      >
        <p>
          La personne ne pourra plus se connecter et ses sessions seront fermées. Son historique
          reste dans le journal d’audit.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove()}
            className={dangerButton}
          >
            {busy ? 'Suppression…' : 'Supprimer'}
          </button>
          <button type="button" onClick={() => setConfirming(false)} className={secondaryButton}>
            Retour
          </button>
        </div>
      </Dialog>
    </section>
  );
}
