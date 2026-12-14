// Tests d'une rubrique de la Direction : rubrique inconnue, adresse propre et cartes affichées.
// Les données de l'API sont simulées.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Page testée.
import SectionPage from './page';
// Fonction simulée ci-dessous.
import { getDirectionSection } from '../../../lib/data';

// Accès aux données simulé.
vi.mock('../../../lib/data', () => ({ getDirectionSection: vi.fn() }));
// Navigation de Next.js simulée : notFound et redirect lèvent une erreur, comme les vrais.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  },
}));

// Affiche la page d'une rubrique avec des paramètres d'adresse.
async function show(rubrique: string, search: Record<string, string> = {}) {
  render(
    await SectionPage({
      params: Promise.resolve({ rubrique }),
      searchParams: Promise.resolve(search),
    }),
  );
}

describe('page d’une rubrique de la Direction', () => {
  beforeEach(() => {
    // Deux pages de tarifs, dont une carte sur celle-ci.
    vi.mocked(getDirectionSection).mockResolvedValue({
      documents: {
        page: 2,
        pageCount: 2,
        total: 13,
        items: [
          {
            id: 'd13',
            type: 'TARIF',
            title: 'Tarifs des communiqués radio',
            description: '',
            year: 2027,
            deadlineAt: null,
            publishedAt: '2026-12-01T09:00:00.000Z',
            region: null,
            file: {
              downloadPath: '/api/v1/documents/d13/download',
              sizeBytes: 2048,
              mimeType: 'application/pdf',
            },
          },
        ],
      },
    });
  });

  it('affiche les cartes de la rubrique demandée, à la page demandée', async () => {
    await show('tarifs', { page: '2' });
    // La bonne rubrique et la bonne page ont été demandées à l'API.
    expect(getDirectionSection).toHaveBeenCalledWith('TARIF', 2);
    // Titre, total et carte.
    expect(screen.getByRole('heading', { level: 1, name: 'Tarifs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '13 documents' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Télécharger « Tarifs des communiqués radio »/ }),
    ).toBeInTheDocument();
    // Pagination, et retour vers la page de la Direction.
    expect(screen.getByRole('navigation', { name: /pagination/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Direction générale' })).toHaveAttribute(
      'href',
      '/direction',
    );
  });

  it('répond 404 pour une rubrique inconnue, sans appeler l’API', async () => {
    await expect(show('resultats-bac')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getDirectionSection).not.toHaveBeenCalled();
  });

  it('ramène une adresse mal formée à sa forme propre', async () => {
    // Page 1 écrite en toutes lettres, ou paramètre inconnu.
    await expect(show('tarifs', { page: '1' })).rejects.toThrow('NEXT_REDIRECT /direction/tarifs');
    await expect(show('appels-d-offres', { page: 'abc' })).rejects.toThrow(
      'NEXT_REDIRECT /direction/appels-d-offres',
    );
  });
});
