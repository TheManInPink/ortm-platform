// Pastille du statut de publication d'un communiqué ou d'un document. Le statut est écrit en
// toutes lettres : la couleur n'est jamais la seule information.

// Libellés.
import { PUBLICATION_STATUS_LABELS } from '../lib/labels';
// Statut.
import type { PublicationStatus } from '../lib/types';

// Couleurs de chaque statut (contrastes du thème vérifiés).
const COLORS: Record<PublicationStatus, string> = {
  BROUILLON: 'bg-fond text-encre',
  PUBLIE: 'bg-vert-50 text-vert-900',
  ARCHIVE: 'bg-rouge-50 text-rouge-900',
};

// Composant serveur ou client.
export function PublicationBadge({ status }: { status: PublicationStatus }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold ${COLORS[status]}`}>
      {PUBLICATION_STATUS_LABELS[status]}
    </span>
  );
}
