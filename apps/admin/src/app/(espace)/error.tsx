'use client';
// Page affichée quand une page de l'espace de travail ne peut pas se charger (API en panne,
// erreur inattendue). En production, Next.js ne transmet pas le détail de l'erreur au
// navigateur : le message reste donc général.

// Effet React.
import { useEffect } from 'react';
// Signalement des erreurs du navigateur.
import { reportClientError } from '@ortm/observability/browser';
// Style des boutons.
import { primaryButton } from '../../components/styles';

// Propriétés données par Next.js.
interface ErrorPageProps {
  // Erreur (son détail n'est disponible qu'en développement).
  error: Error & { digest?: string };
  // Relance le rendu de la page.
  reset: () => void;
}

// Page d'erreur.
export default function WorkspaceError({ error, reset }: ErrorPageProps) {
  // React a attrapé l'erreur : la fenêtre ne la voit pas, il faut donc la signaler ici. Celles du
  // serveur (avec un digest) sont ignorées : il les a déjà signalées.
  useEffect(() => reportClientError(error, 'page'), [error]);
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Cette page ne peut pas s’afficher</h1>
      <p role="alert" className="mt-4 max-w-prose">
        Le service ne répond pas pour le moment, ou une erreur inattendue est survenue. Réessayez
        dans un instant.
      </p>
      {/* Référence utile pour retrouver l'erreur dans les journaux du serveur. */}
      {error.digest && <p className="mt-2 text-sm text-encre-douce">Référence : {error.digest}</p>}
      <button type="button" onClick={reset} className={`mt-6 ${primaryButton}`}>
        Réessayer
      </button>
    </main>
  );
}
