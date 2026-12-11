// Tests du pied de page : coordonnées, réseaux et copyright.

// Rendu et requêtes.
import { render, screen } from '@testing-library/react';
// Composant testé.
import { SiteFooter } from './site-footer';

// L'action serveur n'est pas utile ici.
vi.mock('../lib/newsletter', () => ({ subscribeToNewsletter: vi.fn() }));

describe('pied de page', () => {
  it('montre la lettre, les coordonnées, les réseaux réglés et l’année calculée', () => {
    render(
      <SiteFooter
        siteName="Office de Radio et Télévision du Mali"
        address={'Avenue de l’ORTM\nBamako'}
        phone="+223 20 21 20 19"
        email="contact@ortm.ml"
        facebook="https://facebook.com/ortm"
        x={null}
        youtube="https://youtube.com/@ortm"
        copyrightYear={2026}
      />,
    );
    // Formulaire d'inscription avec ses champs étiquetés.
    expect(screen.getByLabelText('Adresse électronique')).toHaveAttribute('type', 'email');
    expect(screen.getByRole('checkbox', { name: /J’accepte/ })).toBeInTheDocument();
    // Coordonnées cliquables.
    expect(screen.getByRole('link', { name: '+223 20 21 20 19' })).toHaveAttribute(
      'href',
      'tel:+22320212019',
    );
    // Seuls les réseaux réglés apparaissent.
    expect(screen.getByRole('link', { name: /Facebook/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^X/ })).not.toBeInTheDocument();
    // Copyright.
    expect(screen.getByText(/© 2026 Office de Radio et Télévision du Mali/)).toBeInTheDocument();
  });
});
