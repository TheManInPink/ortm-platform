// Lecteur YouTube intégré au site (journaux, épisodes, directs et replays).
// Composant sans état : il s'affiche aussi bien depuis une page serveur que depuis un composant
// client. Quand la page change, React retire le cadre, et la lecture s'arrête avec lui.

// Adresse du lecteur sans cookie de suivi.
import { youtubeEmbedUrl } from '../../lib/players';

// Propriétés.
export interface YouTubePlayerProps {
  // Identifiant de la vidéo (11 caractères).
  videoId: string;
  // Titre du contenu, repris dans le nom du cadre pour les lecteurs d'écran.
  title: string;
}

// Composant.
export function YouTubePlayer({ videoId, title }: YouTubePlayerProps) {
  return (
    // Cadre au format 16/9, fond sombre le temps que YouTube réponde.
    <div className="aspect-video w-full overflow-hidden rounded bg-encre">
      <iframe
        src={youtubeEmbedUrl(videoId)}
        // Nom du cadre : WCAG demande qu'un iframe dise ce qu'il contient.
        title={`Lecteur vidéo : ${title}`}
        // Le cadre n'est chargé que s'il approche de la zone visible.
        loading="lazy"
        // Permissions données au cadre. « autoplay » n'y est pas : YouTube ne peut rien lancer
        // sans un clic dans son propre lecteur.
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        // YouTube refuse d'afficher une vidéo intégrée sans connaître le site qui l'intègre.
        referrerPolicy="strict-origin-when-cross-origin"
        className="h-full w-full"
      />
    </div>
  );
}
