'use client';

// Page d'erreur : l'API ne répond pas, ou un problème imprévu est survenu pendant le rendu.
// Next.js l'affiche à la place du contenu de la page, dans la mise en page commune. Une page
// déjà en cache continue d'être servie : ce cas n'arrive que pour une page jamais construite.

// Effet React.
import { useEffect } from 'react';
// Signalement des erreurs du navigateur.
import { reportClientError } from '@ortm/observability/browser';
// Styles.
import { container, pageTitle, primaryButton } from '../components/styles';

// Propriétés données par Next.js.
interface ErrorPageProps {
  // Erreur. Celles du serveur portent un résumé (digest) qui la relie à ses journaux.
  error: unknown;
  // Nouvel essai : Next.js relit les données et refait le rendu.
  retry: () => void;
}

// Résumé de l'erreur, s'il existe (le message d'une erreur serveur n'est jamais envoyé).
function digestOf(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'digest' in error)
    return typeof error.digest === 'string' ? error.digest : null;
  return null;
}

// Composant client (exigé par Next.js pour les pages d'erreur).
export default function ErrorPage({ error, retry }: ErrorPageProps) {
  // Référence de l'incident.
  const digest = digestOf(error);
  // React a attrapé l'erreur : la fenêtre ne la voit pas, il faut donc la signaler ici. Celles du
  // serveur (avec un digest) sont ignorées : il les a déjà signalées.
  useEffect(() => reportClientError(error, 'page'), [error]);
  return (
    <div className={`${container} space-y-4 py-12`}>
      <h1 className={pageTitle}>Contenu momentanément indisponible</h1>
      <p className="max-w-prose text-lg">
        Nous n’arrivons pas à afficher cette page pour le moment. Réessayez dans quelques instants.
      </p>
      <button type="button" onClick={() => retry()} className={primaryButton}>
        Réessayer
      </button>
      {/* Référence à donner au support : elle permet de retrouver l'erreur dans les journaux. */}
      {digest ? (
        <p className="text-sm text-encre-douce">Référence de l’incident : {digest}</p>
      ) : null}
    </div>
  );
}
