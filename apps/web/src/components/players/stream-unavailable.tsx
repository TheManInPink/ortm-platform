'use client';
// Message affiché quand un flux ne répond pas : « Flux indisponible », un bouton pour réessayer
// et, si on en a un, un lien vers le replay.
// Composant client : sans fonction « onRetry », le bouton relit simplement la page (c'est le cas
// de la page d'un direct, qui est un composant serveur).

// Lien interne et navigation de Next.js.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
// Styles des boutons.
import { primaryButton, secondaryButton } from '../styles';

// Propriétés.
export interface StreamUnavailableProps {
  // Nouvelle tentative. Par défaut : relire la page.
  onRetry?: () => void;
  // Adresse du replay, ou de la liste des replays.
  replayHref?: string | null;
  // Texte du lien vers le replay.
  replayLabel?: string;
}

// Composant.
export function StreamUnavailable({
  onRetry,
  replayHref,
  replayLabel = 'Voir les replays',
}: StreamUnavailableProps) {
  // Navigation, pour relire la page.
  const router = useRouter();
  // Action du bouton.
  const retry = onRetry ?? (() => router.refresh());
  return (
    // « alert » : le message est lu dès qu'il apparaît, sans que la personne le cherche.
    <div role="alert" className="rounded border border-rouge-700 bg-rouge-50 p-4 text-rouge-900">
      <p className="text-lg font-bold">Flux indisponible</p>
      <p className="mt-1">La diffusion ne répond pas pour le moment. Réessayez dans un instant.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" onClick={retry} className={primaryButton}>
          Réessayer
        </button>
        {replayHref ? (
          <Link href={replayHref} className={secondaryButton}>
            {replayLabel}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
