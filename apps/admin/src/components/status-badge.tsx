// Pastille du statut d'un article. Le texte suffit à le comprendre : la couleur n'est qu'un
// repère en plus (critère WCAG « utilisation de la couleur »).

// Type des statuts.
import type { EditorialStatus } from '@ortm/domain';
// Libellés.
import { STATUS_LABELS } from '../lib/labels';

// Couleurs par statut, toutes avec un texte foncé sur un fond clair.
const COLORS: Record<EditorialStatus, string> = {
  BROUILLON: 'bg-fond text-encre border-encre-douce/40',
  EN_RELECTURE: 'bg-jaune-50 text-jaune-800 border-jaune-800/40',
  A_CORRIGER: 'bg-rouge-50 text-rouge-900 border-rouge-700/40',
  APPROUVE: 'bg-vert-50 text-vert-900 border-vert-700/40',
  PLANIFIE: 'bg-vert-50 text-vert-900 border-vert-700/40',
  PUBLIE: 'bg-vert-700 text-papier border-vert-700',
  ARCHIVE: 'bg-papier text-encre-douce border-encre-douce/40',
};

// Pastille.
export function StatusBadge({ status }: { status: EditorialStatus }) {
  return (
    <span
      className={`inline-block rounded-full border px-2.5 py-0.5 text-sm font-semibold ${COLORS[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
