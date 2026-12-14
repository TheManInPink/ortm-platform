// Pastille du statut d'un direct. Le texte suffit à le comprendre : la couleur n'est qu'un repère
// en plus (critère WCAG « utilisation de la couleur »).

// Type des statuts.
import type { LiveStatus } from '@ortm/domain';
// Libellés.
import { LIVE_STATUS_LABELS } from '../lib/labels';

// Couleurs par statut, toutes avec un texte foncé sur un fond clair, sauf le direct en cours.
const COLORS: Record<LiveStatus, string> = {
  PLANIFIE: 'bg-fond text-encre border-encre-douce/40',
  EN_TEST: 'bg-jaune-50 text-jaune-800 border-jaune-800/40',
  EN_DIRECT: 'bg-rouge-700 text-papier border-rouge-700',
  TERMINE: 'bg-fond text-encre border-encre-douce/40',
  REPLAY_DISPONIBLE: 'bg-vert-50 text-vert-900 border-vert-700/40',
  REPLAY_INDISPONIBLE: 'bg-rouge-50 text-rouge-900 border-rouge-700/40',
  ANNULE: 'bg-papier text-encre-douce border-encre-douce/40',
};

// Pastille.
export function LiveStatusBadge({ status }: { status: LiveStatus }) {
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 text-sm font-semibold ${COLORS[status]}`}
    >
      {LIVE_STATUS_LABELS[status]}
    </span>
  );
}
