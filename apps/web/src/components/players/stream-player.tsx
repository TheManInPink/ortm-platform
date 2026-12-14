'use client';
// Lecteur de flux et de fichiers : flux HLS (.m3u8) et sons ou vidéos lus par le navigateur.
// - HLS : Safari et beaucoup de mobiles le lisent seuls. Sinon, on charge hls.js, mais seulement
//   à ce moment-là (import dynamique) : les autres pages du site ne le téléchargent jamais.
// - Rien ne démarre seul : pas d'attribut autoplay, et preload="none". Avec hls.js, seule la
//   liste du flux est lue au départ (pour savoir s'il répond), les morceaux de son et d'image
//   attendent qu'on appuie sur lecture. Les données mobiles coûtent cher au Mali.
// - En cas d'échec : message « Flux indisponible », bouton pour réessayer, lien vers le replay.
// - En quittant la page, le lecteur est nettoyé : hls.js détruit, son arrêté, connexion fermée.

// Type de hls.js seulement : le code de la bibliothèque est chargé plus bas, à la demande.
import type Hls from 'hls.js';
// Outils React.
import { useCallback, useEffect, useRef, useState } from 'react';
// Le navigateur lit-il le HLS tout seul ?
import { playsHlsNatively } from '../../lib/players';
// Message d'échec.
import { StreamUnavailable } from './stream-unavailable';

// Propriétés.
export interface StreamPlayerProps {
  // Adresse du flux ou du fichier.
  url: string;
  // « hls » pour un flux adaptatif, « natif » pour un fichier ou un flux audio simple.
  type: 'hls' | 'natif';
  // Balise utilisée : audio pour une radio ou un son, video pour la télévision.
  element: 'audio' | 'video';
  // Titre du contenu, repris dans le nom du lecteur pour les lecteurs d'écran.
  title: string;
  // Image affichée avant la lecture (vidéo seulement).
  poster?: string | null;
  // Adresse proposée quand le flux ne répond pas (replay, ou liste des replays).
  replayHref?: string | null;
  // Texte de ce lien.
  replayLabel?: string;
}

// Composant.
export function StreamPlayer({
  url,
  type,
  element,
  title,
  poster,
  replayHref,
  replayLabel,
}: StreamPlayerProps) {
  // Balise audio ou vidéo dans la page.
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  // Le flux a-t-il échoué ?
  const [failed, setFailed] = useState(false);
  // Numéro de la tentative : le changer relance le branchement du flux.
  const [attempt, setAttempt] = useState(0);
  // Même fonction de référence à chaque rendu (sinon React la rappellerait à chaque fois).
  const attach = useCallback((node: HTMLMediaElement | null) => {
    mediaRef.current = node;
  }, []);

  // Branchement du flux, refait à chaque tentative ou changement d'adresse.
  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    // Vrai une fois le lecteur démonté : les réponses tardives sont alors ignorées.
    let stopped = false;
    // Instance de hls.js, quand on en a besoin.
    let hls: Hls | null = null;
    // Les morceaux du flux ne sont demandés qu'une fois, au premier appui sur lecture.
    let loading = false;
    // Échec : on affiche le message.
    const fail = () => {
      if (!stopped) setFailed(true);
    };
    // Premier appui sur lecture : hls.js commence à charger le son et l'image.
    const startLoading = () => {
      if (hls && !loading) {
        loading = true;
        hls.startLoad();
      }
    };
    // Erreur du navigateur (fichier absent, format illisible, flux coupé).
    media.addEventListener('error', fail);
    media.addEventListener('play', startLoading);
    if (type === 'natif' || playsHlsNatively(media)) {
      // Le navigateur sait faire : on lui donne l'adresse. Avec preload="none", il n'en lit
      // rien avant le premier appui sur lecture.
      media.src = url;
      // Nouvelle tentative : on lui demande de reprendre depuis le début.
      if (attempt > 0) media.load();
    } else {
      // Sinon, hls.js, téléchargé maintenant et seulement maintenant.
      import('hls.js')
        .then(({ default: HlsClass }) => {
          // Lecteur démonté pendant le téléchargement : on ne branche rien.
          if (stopped) return;
          // Navigateur trop ancien (sans Media Source Extensions).
          if (!HlsClass.isSupported()) return fail();
          // Pas de chargement automatique des morceaux : on attend la lecture.
          hls = new HlsClass({ autoStartLoad: false });
          // Une erreur « fatale » veut dire que hls.js abandonne : flux indisponible.
          hls.on(HlsClass.Events.ERROR, (_event, data) => {
            if (data.fatal) fail();
          });
          // Lecture de la liste du flux, puis branchement sur la balise.
          hls.loadSource(url);
          hls.attachMedia(media);
          // Si la personne a déjà appuyé sur lecture pendant le téléchargement.
          if (!media.paused) startLoading();
        })
        // Bibliothèque impossible à télécharger (réseau coupé).
        .catch(fail);
    }
    // Nettoyage : changement de page, de source, ou nouvelle tentative.
    return () => {
      stopped = true;
      media.removeEventListener('error', fail);
      media.removeEventListener('play', startLoading);
      // hls.js arrête ses téléchargements et libère la balise.
      hls?.destroy();
      // Le son s'arrête, et retirer la source ferme la connexion au flux.
      media.pause();
      media.removeAttribute('src');
      media.load();
    };
  }, [url, type, attempt]);

  // Nouvelle tentative demandée par le bouton.
  const retry = () => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  // Nom du lecteur pour les lecteurs d'écran.
  const label = `${element === 'audio' ? 'Écouter' : 'Regarder'} : ${title}`;
  // Texte pour un navigateur qui ne connaît pas ces balises.
  const fallback = 'Votre navigateur ne sait pas lire ce contenu.';
  return (
    <div className="space-y-3">
      {/* La balise reste dans la page après un échec (cachée), pour pouvoir réessayer.
          Pas de <track> : un direct n'a pas de fichier de sous-titres à part. Les sous-titres
          inclus dans un flux HLS sont affichés par hls.js, et les épisodes ont leur
          transcription écrite sous le lecteur. */}
      {element === 'audio' ? (
        // eslint-disable-next-line jsx-a11y-x/media-has-caption
        <audio
          ref={attach}
          controls
          preload="none"
          aria-label={label}
          hidden={failed}
          className="w-full"
        >
          {fallback}
        </audio>
      ) : (
        // eslint-disable-next-line jsx-a11y-x/media-has-caption
        <video
          ref={attach}
          controls
          preload="none"
          playsInline
          poster={poster ?? undefined}
          aria-label={label}
          hidden={failed}
          className="aspect-video w-full rounded bg-encre"
        >
          {fallback}
        </video>
      )}
      {failed ? (
        <StreamUnavailable onRetry={retry} replayHref={replayHref} replayLabel={replayLabel} />
      ) : null}
    </div>
  );
}
