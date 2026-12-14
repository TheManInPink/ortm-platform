// Tests du choix des lecteurs et des réglages YouTube.

// Fonctions testées.
import { formatDuration, planPlayer, planStream, youtubeEmbedUrl, youtubeId } from './players';

describe('identifiant YouTube', () => {
  // L'identifiant donné par l'API passe en premier.
  it('prend l’identifiant de l’API, sinon le lit dans l’adresse', () => {
    expect(youtubeId({ url: 'peu importe', videoId: 'dQw4w9WgXcQ' })).toBe('dQw4w9WgXcQ');
    expect(youtubeId({ url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' })).toBe(
      'dQw4w9WgXcQ',
    );
    expect(youtubeId({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })).toBe('dQw4w9WgXcQ');
    expect(youtubeId({ url: 'https://youtu.be/dQw4w9WgXcQ' })).toBe('dQw4w9WgXcQ');
    expect(youtubeId({ url: 'https://www.youtube.com/live/dQw4w9WgXcQ' })).toBe('dQw4w9WgXcQ');
  });

  // Adresse inconnue ou identifiant de mauvaise forme : pas de lecteur.
  it('refuse ce qui n’est pas une vidéo YouTube', () => {
    expect(youtubeId({ url: 'pas une adresse' })).toBeNull();
    expect(youtubeId({ url: 'https://www.youtube.com/watch?v=court' })).toBeNull();
    expect(youtubeId({ url: 'https://exemple.ml/video', videoId: '<script>' })).toBeNull();
  });

  // Toujours le domaine sans cookie, et jamais de lecture automatique.
  it('construit une adresse youtube-nocookie sans lecture automatique', () => {
    const url = new URL(youtubeEmbedUrl('dQw4w9WgXcQ'));
    expect(url.origin).toBe('https://www.youtube-nocookie.com');
    expect(url.pathname).toBe('/embed/dQw4w9WgXcQ');
    expect(url.searchParams.get('autoplay')).toBe('0');
  });
});

describe('choix du lecteur', () => {
  // Les trois sources de l'API.
  it('associe chaque source de l’API à un lecteur', () => {
    expect(
      planPlayer({ kind: 'YOUTUBE', url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' }),
    ).toEqual({ type: 'youtube', videoId: 'dQw4w9WgXcQ' });
    expect(planPlayer({ kind: 'HLS', url: 'https://flux.ortm.ml/ortm1.m3u8' })).toEqual({
      type: 'hls',
      url: 'https://flux.ortm.ml/ortm1.m3u8',
    });
    expect(planPlayer({ kind: 'FICHIER', url: 'https://api.ortm.ml/media/1' })).toEqual({
      type: 'natif',
      url: 'https://api.ortm.ml/media/1',
    });
  });

  // Rien à lire, ou type inconnu : pas de lecteur cassé.
  it('ne propose rien sans source ou pour un type inconnu', () => {
    expect(planPlayer(null)).toBeNull();
    expect(planPlayer({ kind: 'VIMEO', url: 'https://vimeo.com/1' })).toBeNull();
  });

  // Flux continu d'une chaîne.
  it('lit le flux d’une radio avec la balise audio ou hls.js', () => {
    expect(planStream('https://flux.ortm.ml/radio.mp3', 'AUDIO')).toEqual({
      type: 'natif',
      url: 'https://flux.ortm.ml/radio.mp3',
    });
    expect(planStream('https://flux.ortm.ml/radio.m3u8', 'HLS')).toEqual({
      type: 'hls',
      url: 'https://flux.ortm.ml/radio.m3u8',
    });
    expect(planStream(null, 'HLS')).toBeNull();
    expect(planStream('https://flux.ortm.ml/radio.mp3', null)).toBeNull();
  });

  // Durées.
  it('écrit les durées simplement', () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(20)).toBe('1 min');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(65 * 60)).toBe('1 h 05');
  });
});
