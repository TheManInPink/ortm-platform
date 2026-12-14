// Tests de la carte d'un document de la Direction : type, dates, poids du fichier et
// téléchargement.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Type du document.
import type { DocumentCardFragment } from '@ortm/api-client';
// Composant testé.
import { DocumentCard } from './document-card';

// Adresse publique de l'API, et moment du rendu.
const API = 'https://api.ortm.test';
const NOW = new Date('2026-12-10T12:00:00.000Z');

// Document de test, à compléter selon le cas.
const doc = (patch: Partial<DocumentCardFragment>): DocumentCardFragment => ({
  id: 'd1',
  type: 'APPEL_OFFRES',
  title: 'Achat de caméras pour ORTM 2',
  description: '',
  year: 2026,
  deadlineAt: '2026-12-31T17:00:00.000Z',
  publishedAt: '2026-12-01T09:00:00.000Z',
  region: null,
  file: {
    downloadPath: '/api/v1/documents/d1/download',
    sizeBytes: 245_760,
    mimeType: 'application/pdf',
  },
  ...patch,
});

describe('DocumentCard', () => {
  it('affiche le type, les dates, le poids et le lien de téléchargement d’un appel d’offres', () => {
    render(<DocumentCard document={doc({})} apiUrl={API} now={NOW} />);
    // Type et état.
    expect(screen.getByText('Appel d’offres')).toBeInTheDocument();
    expect(screen.getByText('Ouvert')).toBeInTheDocument();
    // Titre.
    expect(
      screen.getByRole('heading', { level: 3, name: 'Achat de caméras pour ORTM 2' }),
    ).toBeInTheDocument();
    // Dates lisibles, avec leur valeur exacte pour les machines.
    expect(screen.getByText('1 décembre 2026')).toHaveAttribute(
      'datetime',
      '2026-12-01T09:00:00.000Z',
    );
    expect(screen.getByText('31 décembre 2026 à 17:00')).toBeInTheDocument();
    // Lien de téléchargement : adresse de l'API, type et poids annoncés, titre pour les lecteurs
    // d'écran.
    const link = screen.getByRole('link', {
      name: 'Télécharger « Achat de caméras pour ORTM 2 » (PDF, 240 Ko)',
    });
    expect(link).toHaveAttribute('href', `${API}/api/v1/documents/d1/download`);
  });

  it('dit qu’un appel d’offres est clos après sa date limite', () => {
    render(
      <DocumentCard
        document={doc({ deadlineAt: '2026-11-30T17:00:00.000Z' })}
        apiUrl={API}
        now={NOW}
      />,
    );
    expect(screen.getByText('Clos')).toBeInTheDocument();
    expect(screen.queryByText('Ouvert')).not.toBeInTheDocument();
  });

  it('montre la biographie rédigée d’un ancien directeur, même sans fichier', () => {
    render(
      <DocumentCard
        document={doc({
          type: 'BIOGRAPHIE_DG',
          title: 'Directeur général de 1992 à 1999',
          description: 'Journaliste de formation.\nIl a lancé la deuxième chaîne.',
          deadlineAt: null,
          year: null,
          file: null,
        })}
        apiUrl={API}
        now={NOW}
        headingLevel="h2"
      />,
    );
    // Type, titre au niveau demandé et texte.
    expect(screen.getByText('Biographie')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Directeur général de 1992 à 1999' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Il a lancé la deuxième chaîne/)).toBeInTheDocument();
    // Ni état d'appel d'offres, ni lien de téléchargement.
    expect(screen.queryByText('Ouvert')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('annonce un tableur de tarifs et sa région', () => {
    render(
      <DocumentCard
        document={doc({
          type: 'TARIF',
          title: 'Tarifs de Kayes',
          deadlineAt: null,
          region: { slug: 'kayes', name: 'Kayes' },
          file: {
            downloadPath: '/api/v1/documents/d2/download',
            sizeBytes: 1_572_864,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        })}
        apiUrl={API}
        now={NOW}
      />,
    );
    expect(screen.getByText('Tarifs')).toBeInTheDocument();
    expect(screen.getByText('Kayes')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAccessibleName(
      'Télécharger « Tarifs de Kayes » (tableur, 1,5 Mo)',
    );
  });
});
