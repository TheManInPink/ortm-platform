// Tests de la page d'un communiqué : texte, pièce jointe et page 404.
// Les données de l'API sont simulées.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Page testée.
import CommuniquePage from './page';
// Fonction simulée ci-dessous.
import { getCommunique } from '../../../lib/data';

// Accès aux données simulé.
vi.mock('../../../lib/data', () => ({ getCommunique: vi.fn() }));
// Navigation de Next.js simulée : notFound lève une erreur, comme le vrai.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

// Affiche la page d'un communiqué.
async function show() {
  render(await CommuniquePage({ params: Promise.resolve({ slug: 'conseil-2026-12-03' }) }));
}

describe('page d’un communiqué', () => {
  it('affiche le titre, la date de la séance, le texte et la pièce jointe', async () => {
    vi.mocked(getCommunique).mockResolvedValue({
      id: 'cm1',
      slug: 'conseil-2026-12-03',
      title: 'Communiqué du Conseil des ministres du 3 décembre 2026',
      sessionDate: '2026-12-03',
      body: '<p>Le Conseil des ministres s’est réuni au palais de Koulouba.</p>',
      file: {
        downloadPath: '/api/v1/communiques/conseil-2026-12-03/download',
        sizeBytes: 245_760,
        mimeType: 'application/pdf',
      },
    });
    await show();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Communiqué du Conseil des ministres du 3 décembre 2026',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('3 décembre 2026')).toHaveAttribute('datetime', '2026-12-03');
    expect(screen.getByText(/palais de Koulouba/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Télécharger le communiqué (PDF, 240 Ko)' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/\/communiques\/conseil-2026-12-03\/download$/),
    );
  });

  it('se passe de lien quand le communiqué n’a qu’un texte', async () => {
    vi.mocked(getCommunique).mockResolvedValue({
      id: 'cm2',
      slug: 'conseil-2026-12-03',
      title: 'Communiqué sans pièce jointe',
      sessionDate: '2026-12-03',
      body: '<p>Texte seul.</p>',
      file: null,
    });
    await show();
    expect(screen.getByText('Texte seul.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Télécharger/ })).not.toBeInTheDocument();
  });

  it('répond 404 pour un communiqué absent ou en brouillon', async () => {
    vi.mocked(getCommunique).mockResolvedValue(null);
    await expect(show()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
