// Tests des lecteurs : YouTube sans cookie, flux HLS (hls.js simulé), balise native, message
// « Flux indisponible », chargement au clic et nettoyage quand le lecteur disparaît.

// Rendu, requêtes et événements.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
// Clics réalistes.
import userEvent from '@testing-library/user-event';
// Composants testés.
import { DeferredPlayer } from './deferred-player';
import { MediaPlayer } from './media-player';
import { StreamPlayer } from './stream-player';
import { YouTubePlayer } from './youtube-player';

// Faux hls.js : il note ce qu'on lui demande, et les tests déclenchent ses erreurs.
const fakeHls = vi.hoisted(() => {
  // Instances créées pendant un test.
  const instances: FakeHls[] = [];
  // Événements utilisés par le lecteur.
  const Events = { ERROR: 'hlsError' } as const;
  // Fausse classe Hls.
  class FakeHls {
    // Réglages reçus.
    constructor(readonly config: { autoStartLoad?: boolean }) {
      instances.push(this);
    }
    // Navigateur compatible.
    static isSupported = vi.fn(() => true);
    static Events = Events;
    // Écouteurs enregistrés.
    handlers = new Map<string, (event: string, data: { fatal: boolean }) => void>();
    on(event: string, handler: (event: string, data: { fatal: boolean }) => void) {
      this.handlers.set(event, handler);
    }
    loadSource = vi.fn();
    attachMedia = vi.fn();
    startLoad = vi.fn();
    destroy = vi.fn();
    // Simule une erreur de hls.js.
    emitError(fatal: boolean) {
      this.handlers.get(Events.ERROR)?.(Events.ERROR, { fatal });
    }
  }
  return { FakeHls, instances };
});
vi.mock('hls.js', () => ({ default: fakeHls.FakeHls }));

// Le message d'échec utilise la navigation de Next.js.
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

// jsdom ne sait pas lire de média : on remplace ces méthodes par des espions.
let pause: ReturnType<typeof vi.spyOn>;
let load: ReturnType<typeof vi.spyOn>;
let canPlayType: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  fakeHls.instances.length = 0;
  fakeHls.FakeHls.isSupported.mockReturnValue(true);
  pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
  // Par défaut, le navigateur ne lit pas le HLS tout seul (comme Chrome ou Firefox).
  canPlayType = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
});
// Les lecteurs sont démontés avant de rendre à jsdom ses vraies méthodes (qui se plaignent).
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Balise média de la page.
const mediaElement = () => document.querySelector<HTMLMediaElement>('audio, video');

describe('lecteur YouTube', () => {
  it('passe par youtube-nocookie.com, sans lecture automatique', () => {
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" title="Journal de 20H" />);
    const frame = screen.getByTitle('Lecteur vidéo : Journal de 20H');
    const src = new URL(frame.getAttribute('src') ?? '');
    expect(src.origin).toBe('https://www.youtube-nocookie.com');
    expect(src.searchParams.get('autoplay')).toBe('0');
    // Le cadre n'a pas le droit de lancer la lecture seul.
    expect(frame.getAttribute('allow')).not.toContain('autoplay');
  });
});

describe('lecteur de flux natif', () => {
  // Son d'un épisode ou flux audio d'une radio.
  it('ne lance rien tout seul, puis affiche « Flux indisponible » en cas d’erreur', async () => {
    const user = userEvent.setup();
    render(
      <StreamPlayer
        url="https://flux.ortm.ml/radio.mp3"
        type="natif"
        element="audio"
        title="Radio Mali"
        replayHref="/emissions?chaine=radiomali"
        replayLabel="Réécouter les émissions"
      />,
    );
    const media = mediaElement();
    // Balise audio avec ses commandes, sans lecture automatique ni préchargement.
    expect(media?.tagName).toBe('AUDIO');
    expect(media).toHaveAccessibleName('Écouter : Radio Mali');
    expect(media?.autoplay).toBe(false);
    expect(media?.getAttribute('preload')).toBe('none');
    expect(media?.getAttribute('src')).toBe('https://flux.ortm.ml/radio.mp3');
    // hls.js n'a pas été chargé pour un flux simple.
    expect(fakeHls.instances).toHaveLength(0);
    // Le flux tombe en panne.
    act(() => {
      media?.dispatchEvent(new Event('error'));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Flux indisponible');
    expect(screen.getByRole('link', { name: 'Réécouter les émissions' })).toHaveAttribute(
      'href',
      '/emissions?chaine=radiomali',
    );
    // Nouvelle tentative : le message disparaît et la source est rechargée.
    load.mockClear();
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mediaElement()?.getAttribute('src')).toBe('https://flux.ortm.ml/radio.mp3');
    expect(load).toHaveBeenCalled();
  });

  // Changement de page : le son s'arrête et la connexion se ferme.
  it('se nettoie quand il disparaît de la page', () => {
    const { unmount } = render(
      <StreamPlayer url="https://flux.ortm.ml/radio.mp3" type="natif" element="audio" title="X" />,
    );
    const media = mediaElement();
    unmount();
    expect(pause).toHaveBeenCalled();
    expect(media?.hasAttribute('src')).toBe(false);
  });
});

describe('lecteur HLS', () => {
  // Chrome, Firefox : hls.js est chargé à ce moment-là, et ne télécharge que la liste du flux.
  it('charge hls.js à la demande et attend la lecture pour télécharger le flux', async () => {
    render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
      />,
    );
    await waitFor(() => expect(fakeHls.instances).toHaveLength(1));
    const hls = fakeHls.instances[0];
    const media = mediaElement();
    expect(media?.tagName).toBe('VIDEO');
    expect(media?.autoplay).toBe(false);
    expect(hls?.config.autoStartLoad).toBe(false);
    expect(hls?.loadSource).toHaveBeenCalledWith('https://flux.ortm.ml/ortm1.m3u8');
    expect(hls?.attachMedia).toHaveBeenCalledWith(media);
    expect(hls?.startLoad).not.toHaveBeenCalled();
    // Premier appui sur lecture : le téléchargement commence, une seule fois.
    fireEvent.play(media as HTMLMediaElement);
    fireEvent.play(media as HTMLMediaElement);
    expect(hls?.startLoad).toHaveBeenCalledTimes(1);
  });

  // Erreur fatale de hls.js : message et nouvelle tentative avec une nouvelle instance.
  it('affiche « Flux indisponible » et réessaie avec un hls.js neuf', async () => {
    const user = userEvent.setup();
    render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
        replayHref="/directs#replays"
      />,
    );
    await waitFor(() => expect(fakeHls.instances).toHaveLength(1));
    // Une erreur passagère ne change rien.
    act(() => fakeHls.instances[0]?.emitError(false));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Une erreur fatale affiche le message.
    act(() => fakeHls.instances[0]?.emitError(true));
    expect(screen.getByRole('alert')).toHaveTextContent('Flux indisponible');
    expect(screen.getByRole('link', { name: 'Voir les replays' })).toHaveAttribute(
      'href',
      '/directs#replays',
    );
    // Réessayer détruit l'ancien hls.js et en branche un nouveau.
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(fakeHls.instances).toHaveLength(2));
    expect(fakeHls.instances[0]?.destroy).toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // Safari : le navigateur lit le HLS seul, hls.js n'est jamais téléchargé.
  it('laisse le navigateur lire le HLS quand il sait le faire', () => {
    canPlayType.mockReturnValue('maybe');
    render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
      />,
    );
    expect(mediaElement()?.getAttribute('src')).toBe('https://flux.ortm.ml/ortm1.m3u8');
    expect(fakeHls.instances).toHaveLength(0);
  });

  // Navigateur trop ancien pour hls.js.
  it('dit que le flux est indisponible si hls.js ne peut pas fonctionner', async () => {
    fakeHls.FakeHls.isSupported.mockReturnValue(false);
    render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Flux indisponible');
  });

  // Changement de page : hls.js est détruit et la balise libérée.
  it('détruit hls.js quand le lecteur disparaît', async () => {
    const { unmount } = render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
      />,
    );
    await waitFor(() => expect(fakeHls.instances).toHaveLength(1));
    unmount();
    expect(fakeHls.instances[0]?.destroy).toHaveBeenCalled();
    expect(pause).toHaveBeenCalled();
  });

  // Démonté avant la fin du téléchargement de hls.js : rien n'est branché.
  it('ne branche rien si la page a changé pendant le téléchargement', async () => {
    const { unmount } = render(
      <StreamPlayer
        url="https://flux.ortm.ml/ortm1.m3u8"
        type="hls"
        element="video"
        title="ORTM 1"
      />,
    );
    unmount();
    // On laisse à l'import dynamique le temps de se terminer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(fakeHls.instances).toHaveLength(0);
  });
});

describe('lecteur chargé au clic', () => {
  it('n’ajoute le lecteur qu’après le clic, et lui donne le focus', async () => {
    const user = userEvent.setup();
    render(
      <DeferredPlayer label="Regarder : Journal de 20H" poster={{ url: '/a.jpg', altText: 'A' }}>
        <MediaPlayer
          plan={{ type: 'youtube', videoId: 'dQw4w9WgXcQ' }}
          title="Journal de 20H"
          element="video"
        />
      </DeferredPlayer>,
    );
    // Avant le clic : aucun cadre YouTube.
    expect(screen.queryByTitle('Lecteur vidéo : Journal de 20H')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Regarder : Journal de 20H' }));
    // Après : le lecteur est là, avec le focus.
    const frame = screen.getByTitle('Lecteur vidéo : Journal de 20H');
    expect(frame).toHaveFocus();
  });
});
