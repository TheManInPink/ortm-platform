// Tests des composants partagés, avec React Testing Library : on vérifie ce que voit
// l'utilisateur (texte, rôle, focus), pas le détail du code.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Simulation du clavier.
import userEvent from '@testing-library/user-event';
// Composants testés.
import { ApiStatus } from './api-status';
import { SkipLink } from './skip-link';

// Pastille d'état de l'API.
describe('ApiStatus', () => {
  // Cas normal.
  it('annonce que l’API répond', () => {
    // Rendu.
    render(<ApiStatus status="ok" />);
    // Le message est dans une zone « status », lue par les lecteurs d'écran.
    expect(screen.getByRole('status')).toHaveTextContent('L’API répond normalement.');
  });

  // Cas d'erreur.
  it('annonce une panne avec un texte, pas seulement une couleur', () => {
    // Rendu.
    render(<ApiStatus status="unavailable" />);
    // Le texte suffit à comprendre l'état.
    expect(screen.getByRole('status')).toHaveTextContent('L’API ne répond pas pour le moment.');
    // Les couleurs d'erreur sont appliquées.
    expect(screen.getByRole('status')).toHaveClass('text-rouge-900', 'bg-rouge-50');
  });
});

// Lien d'évitement.
describe('SkipLink', () => {
  // Navigation au clavier.
  it('est le premier élément atteint avec la touche Tab', async () => {
    // Simulateur de clavier.
    const user = userEvent.setup();
    // Rendu avec un autre lien après lui.
    render(
      <>
        <SkipLink />
        <a href="/autre">Autre lien</a>
      </>,
    );
    // Premier appui sur Tab.
    await user.tab();
    // Le lien d'évitement reçoit le focus et pointe vers le contenu.
    const link = screen.getByRole('link', { name: 'Aller au contenu' });
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute('href', '#contenu');
  });
});
