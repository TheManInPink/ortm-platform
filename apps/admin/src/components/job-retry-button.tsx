'use client';
// Bouton qui remet dans la file une tâche abandonnée après tous ses essais (par exemple un
// paquet de la lettre d'information pendant une panne du serveur de courriel). À utiliser une
// fois la cause réparée : la tâche repart avec un nouvel essai.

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
// Forme d'une tâche abandonnée.
import type { FailedJob } from '../lib/types';
// Styles communs.
import { secondaryButton } from './styles';

// Propriétés.
interface JobRetryButtonProps {
  // Tâche concernée.
  job: Pick<FailedJob, 'id' | 'queue' | 'label'>;
}

// Composant.
export function JobRetryButton({ job }: JobRetryButtonProps) {
  // Appel du BFF et navigation.
  const bff = useBff();
  const router = useRouter();
  // Bouton inactif tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Envoi en cours et erreur.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Relance.
  const retry = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await bff(`/bff/api/admin/jobs/${job.queue}/${job.id}/retry`, { method: 'POST' });
      // La tâche quitte la liste des échecs.
      router.refresh();
    } catch (error) {
      // Déjà relancée par quelqu'un d'autre, droit retiré...
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        disabled={!hydrated || busy}
        onClick={() => void retry()}
        className={secondaryButton}
      >
        {busy ? 'Relance…' : 'Relancer'} <span className="sr-only">la tâche « {job.label} »</span>
      </button>
      {problem && (
        <p role="alert" className="mt-2 text-sm font-semibold text-rouge-700">
          {problem}
        </p>
      )}
    </div>
  );
}
