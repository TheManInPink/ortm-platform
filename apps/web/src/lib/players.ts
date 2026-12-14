// Choix et réglages des lecteurs audiovisuels du site.
// L'API décrit chaque source par un « kind » : YOUTUBE (vidéo ou direct YouTube), HLS (flux
// adaptatif .m3u8) ou FICHIER (son ou vidéo téléversé). Les chaînes ont aussi un flux continu,
// décrit par « streamKind » : HLS, AUDIO ou YOUTUBE. Ces fonctions ramènent tout cela à trois
// lecteurs : le lecteur YouTube, le lecteur HLS (hls.js) et le lecteur natif du navigateur.
// Règle commune : aucune lecture ne démarre toute seule, c'est toujours la personne qui appuie
// sur lecture.

// Source telle que l'API la donne (journal, épisode, direct).
export interface PlayerSource {
  // YOUTUBE, HLS ou FICHIER.
  kind: string;
  // Adresse de la vidéo, du flux ou du fichier.
  url: string;
  // Identifiant de la vidéo YouTube, quand c'en est une.
  videoId?: string | null;
}

// Ce que le site sait lire.
export type PlayerPlan =
  // Vidéo YouTube, dans un cadre youtube-nocookie.com.
  | { type: 'youtube'; videoId: string }
  // Flux adaptatif lu par hls.js (ou par le navigateur quand il sait le faire, comme Safari).
  | { type: 'hls'; url: string }
  // Fichier ou flux simple lu par la balise <audio> ou <video> du navigateur.
  | { type: 'natif'; url: string };

// Forme d'un identifiant de vidéo YouTube : 11 caractères.
const YOUTUBE_ID = /^[\w-]{11}$/;

// Identifiant YouTube tiré d'un identifiant direct ou d'une adresse (youtube.com, youtu.be,
// youtube-nocookie.com). Rien si l'adresse n'est pas reconnue.
export function youtubeId(source: { url: string; videoId?: string | null }): string | null {
  // Identifiant donné par l'API : le plus sûr.
  if (source.videoId && YOUTUBE_ID.test(source.videoId)) return source.videoId;
  // Sinon, on lit l'adresse.
  if (!URL.canParse(source.url)) return null;
  const url = new URL(source.url);
  // Lien court youtu.be/ID.
  const short = url.hostname === 'youtu.be' ? url.pathname.slice(1) : null;
  // Adresse longue : /watch?v=ID, /embed/ID ou /live/ID.
  const long =
    url.searchParams.get('v') ?? /^\/(?:embed|live)\/([\w-]+)/.exec(url.pathname)?.[1] ?? null;
  const id = short || long;
  return id && YOUTUBE_ID.test(id) ? id : null;
}

// Adresse du lecteur YouTube intégré. On passe toujours par youtube-nocookie.com : YouTube n'y
// dépose pas de cookie de suivi tant que la vidéo n'est pas lancée. autoplay=0 dit clairement
// qu'aucune lecture ne part seule, rel=0 limite les suggestions de fin à la même chaîne.
export function youtubeEmbedUrl(videoId: string): string {
  const params = new URLSearchParams({ autoplay: '0', rel: '0', playsinline: '1' });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params}`;
}

// Choisit le lecteur d'une source de l'API (journal, épisode, direct).
export function planPlayer(source: PlayerSource | null | undefined): PlayerPlan | null {
  // Pas de source : pas de lecteur.
  if (!source?.url) return null;
  // Majuscules, pour accepter aussi « youtube ».
  const kind = source.kind.toUpperCase();
  // Vidéo YouTube.
  if (kind === 'YOUTUBE') {
    const videoId = youtubeId(source);
    return videoId ? { type: 'youtube', videoId } : null;
  }
  // Flux adaptatif.
  if (kind === 'HLS') return { type: 'hls', url: source.url };
  // Fichier téléversé.
  if (kind === 'FICHIER') return { type: 'natif', url: source.url };
  // Type inconnu (nouveauté de l'API) : on n'affiche rien plutôt qu'un lecteur cassé.
  return null;
}

// Choisit le lecteur du flux continu d'une chaîne (pages des radios).
export function planStream(
  streamUrl: string | null | undefined,
  streamKind: string | null | undefined,
): PlayerPlan | null {
  // Pas de flux réglé pour cette chaîne.
  if (!streamUrl || !streamKind) return null;
  // Flux audio simple (MP3, AAC) : la balise <audio> suffit.
  if (streamKind === 'AUDIO') return { type: 'natif', url: streamUrl };
  // Les deux autres types ont la même forme que les sources de l'API.
  return planPlayer({ kind: streamKind, url: streamUrl });
}

// Le navigateur lit-il le HLS tout seul ? C'est le cas de Safari et de la plupart des
// navigateurs mobiles. Alors hls.js est inutile, et on ne le télécharge pas.
export function playsHlsNatively(media: HTMLMediaElement): boolean {
  return media.canPlayType('application/vnd.apple.mpegurl') !== '';
}

// Durée lisible : « 45 min », « 1 h 05 ».
export function formatDuration(seconds: number | null | undefined): string | null {
  // Durée inconnue.
  if (!seconds || seconds <= 0) return null;
  const minutes = Math.round(seconds / 60);
  // Moins d'une heure.
  if (minutes < 60) return `${Math.max(minutes, 1)} min`;
  // Heures et minutes.
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}
