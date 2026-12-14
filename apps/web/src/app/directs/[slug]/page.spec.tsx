// Tests de la page d'un direct : la même adresse montre l'annonce, puis le direct, puis le
// replay. Les données de l'API sont simulées.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Type du direct.
import type { LiveQuery } from '@ortm/api-client';
// Page testée.
import LivePage from './page';
// Fonction simulée ci-dessous.
import { getLive } from '../../../lib/data';

// Accès aux données simulé (la valeur de REVALIDATE_LIVE est reprise).
vi.mock('../../../lib/data', () => ({ getLive: vi.fn(), REVALIDATE_LIVE: 30 }));
// Navigation de Next.js simulée : notFound lève une erreur, comme le vrai.
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

// Direct de test, à compléter selon le statut.
const live = (patch: Partial<LiveQuery['live']>): LiveQuery['live'] => ({
  id: 'l1',
  slug: 'session-assemblee',
  title: 'Session de l’Assemblée nationale',
  description: 'Suivez les débats.',
  status: 'PLANIFIE',
  isLive: false,
  scheduledStartAt: '2026-12-10T20:00:00.000Z',
  startedAt: null,
  endedAt: null,
  channel: { slug: 'ortm1', name: 'ORTM 1' },
  thumbnail: null,
  notice: null,
  player: null,
  ...patch,
});

// Affiche la page pour un direct donné.
async function show(data: LiveQuery['live'] | null) {
  vi.mocked(getLive).mockResolvedValue(data);
  render(await LivePage({ params: Promise.resolve({ slug: 'session-assemblee' }) }));
}

// Lecteur YouTube de la page.
const youtubeFrame = () => screen.queryByTitle(/^Lecteur vidéo/);

describe('page d’un direct', () => {
  beforeEach(() => vi.mocked(getLive).mockReset());

  // Avant : l'annonce et le message de l'API, sans lecteur.
  it('annonce un direct à venir', async () => {
    await show(live({ notice: 'Le direct n’a pas encore commencé.' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Session de l’Assemblée nationale',
    );
    expect(screen.getByText('À venir')).toBeInTheDocument();
    expect(screen.getByText(/Prévu le jeudi 10 décembre 2026 à 20:00/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Le direct n’a pas encore commencé.');
    expect(youtubeFrame()).not.toBeInTheDocument();
  });

  // Pendant : le lecteur YouTube sans cookie.
  it('montre le lecteur pendant le direct', async () => {
    await show(
      live({
        status: 'EN_DIRECT',
        isLive: true,
        startedAt: '2026-12-10T20:01:00.000Z',
        player: {
          kind: 'YOUTUBE',
          videoId: 'dQw4w9WgXcQ',
          url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        },
      }),
    );
    expect(screen.getByText('En direct')).toBeInTheDocument();
    expect(youtubeFrame()?.getAttribute('src')).toMatch(
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/,
    );
  });

  // Pendant, mais sans lecteur : « Flux indisponible », réessayer, lien vers les replays.
  it('dit que le flux est indisponible quand le direct n’a pas de lecteur', async () => {
    await show(live({ status: 'EN_DIRECT', isLive: true }));
    expect(screen.getByRole('alert')).toHaveTextContent('Flux indisponible');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir les replays' })).toHaveAttribute(
      'href',
      '/directs#replays',
    );
  });

  // Juste après : le replay se prépare.
  it('annonce le replay en préparation', async () => {
    await show(
      live({
        status: 'TERMINE',
        startedAt: '2026-12-10T20:01:00.000Z',
        endedAt: '2026-12-10T22:00:00.000Z',
        notice: 'Le replay est en cours de préparation.',
      }),
    );
    expect(screen.getByText('Replay bientôt')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Le replay est en cours de préparation.');
  });

  // Après : la même page est celle du replay.
  it('devient la page du replay', async () => {
    await show(
      live({
        status: 'REPLAY_DISPONIBLE',
        startedAt: '2026-12-10T20:01:00.000Z',
        endedAt: '2026-12-10T22:00:00.000Z',
        player: {
          kind: 'YOUTUBE',
          videoId: 'dQw4w9WgXcQ',
          url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
        },
      }),
    );
    expect(screen.getByText('Replay')).toBeInTheDocument();
    expect(screen.getByText(/Diffusé le jeudi 10 décembre 2026 à 20:01/)).toBeInTheDocument();
    expect(youtubeFrame()).toBeInTheDocument();
  });

  // Direct inconnu, annulé ou en test privé : page 404.
  it('renvoie la page 404 pour un direct qui n’est pas public', async () => {
    await expect(show(null)).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
