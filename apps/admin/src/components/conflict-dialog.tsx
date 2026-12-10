'use client';
// Fenêtre affichée quand l'API répond 409 : l'article a changé depuis qu'on l'a ouvert
// (quelqu'un l'a modifié, ou son statut a changé). On propose de recharger la dernière version.

// Navigation de Next.js : refresh() relit les données de la page sans tout recharger.
import { useRouter } from 'next/navigation';
// Fenêtre modale.
import { Dialog } from './dialog';
// Styles des boutons.
import { primaryButton, secondaryButton } from './styles';

// Propriétés.
interface ConflictDialogProps {
  // Message de l'API, ou null quand il n'y a pas de conflit.
  message: string | null;
  // Fermeture de la fenêtre.
  onClose: () => void;
}

// Fenêtre.
export function ConflictDialog({ message, onClose }: ConflictDialogProps) {
  // Navigation.
  const router = useRouter();
  return (
    <Dialog
      role="alertdialog"
      title="L’article a changé entre-temps"
      open={message !== null}
      onClose={onClose}
    >
      <p>{message}</p>
      <p className="mt-2">
        Rechargez l’article pour voir sa dernière version. Vos modifications non enregistrées seront
        perdues : copiez-les d’abord si vous voulez les garder.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {/* Les données de la page sont relues ; le formulaire reprend la dernière version. */}
        <button
          type="button"
          onClick={() => {
            router.refresh();
            onClose();
          }}
          className={primaryButton}
        >
          Recharger l’article
        </button>
        <button type="button" onClick={onClose} className={secondaryButton}>
          Fermer
        </button>
      </div>
    </Dialog>
  );
}
