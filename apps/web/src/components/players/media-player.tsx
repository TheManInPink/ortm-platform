// Aiguillage vers le bon lecteur : YouTube, ou lecteur de flux (hls.js ou balise native).
// Composant sans état : une page serveur l'utilise directement, avec le plan calculé par
// lib/players.ts.

// Plan de lecture.
import type { PlayerPlan } from '../../lib/players';
// Lecteurs.
import { StreamPlayer } from './stream-player';
import { YouTubePlayer } from './youtube-player';

// Propriétés.
export interface MediaPlayerProps {
  // Lecteur choisi et adresse.
  plan: PlayerPlan;
  // Titre du contenu.
  title: string;
  // Balise pour un flux ou un fichier : audio (radio, son) ou video (télévision).
  element: 'audio' | 'video';
  // Image avant la lecture (vidéo).
  poster?: string | null;
  // Adresse proposée quand le flux ne répond pas.
  replayHref?: string | null;
  // Texte de ce lien.
  replayLabel?: string;
}

// Composant.
export function MediaPlayer({
  plan,
  title,
  element,
  poster,
  replayHref,
  replayLabel,
}: MediaPlayerProps) {
  // Vidéo YouTube.
  if (plan.type === 'youtube') return <YouTubePlayer videoId={plan.videoId} title={title} />;
  // Flux HLS, fichier ou flux audio simple.
  return (
    <StreamPlayer
      url={plan.url}
      type={plan.type}
      element={element}
      title={title}
      poster={poster}
      replayHref={replayHref}
      replayLabel={replayLabel}
    />
  );
}
