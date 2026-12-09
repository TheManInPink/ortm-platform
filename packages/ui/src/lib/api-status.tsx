// Pastille qui dit si l'API répond. Le texte porte l'information, la couleur ne fait que
// l'appuyer : une personne qui ne distingue pas le vert du rouge comprend quand même.

// État affiché, le même que celui renvoyé par checkApiHealth (@ortm/api-client).
export type ApiStatusValue = 'ok' | 'unavailable';

// Propriétés du composant.
export interface ApiStatusProps {
  // État de l'API.
  status: ApiStatusValue;
}

// Texte et couleurs de chaque état.
const variants = {
  // L'API et sa base répondent.
  ok: {
    label: 'L’API répond normalement.',
    box: 'border-vert-700 bg-vert-50 text-vert-900',
    dot: 'bg-vert-500',
  },
  // L'API est éteinte, injoignable ou sans base.
  unavailable: {
    label: 'L’API ne répond pas pour le moment.',
    box: 'border-rouge-700 bg-rouge-50 text-rouge-900',
    dot: 'bg-rouge-600',
  },
} satisfies Record<ApiStatusValue, { label: string; box: string; dot: string }>;

// Composant affiché sur la page d'accueil des deux fronts.
export function ApiStatus({ status }: ApiStatusProps) {
  // Réglages de l'état demandé.
  const variant = variants[status];
  // « role=status » : un lecteur d'écran annonce le message s'il change.
  return (
    <p
      role="status"
      data-status={status}
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium ${variant.box}`}
    >
      {/* Pastille décorative, ignorée par les lecteurs d'écran. */}
      <span aria-hidden="true" className={`size-2.5 rounded-full ${variant.dot}`} />
      {variant.label}
    </p>
  );
}
