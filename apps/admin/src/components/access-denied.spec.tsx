// Tests de la page « Accès refusé » : la permission manquante est nommée en clair, et un lien
// ramène au tableau de bord.

// Rendu.
import { render, screen } from '@testing-library/react';
// Élément testé.
import { AccessDenied } from './access-denied';

describe('AccessDenied', () => {
  // Message et lien.
  it('nomme la permission manquante et propose de revenir', () => {
    render(<AccessDenied permission="settings:manage" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Votre compte n’a pas la permission « Modifier les paramètres globaux du site »',
    );
    expect(screen.getByRole('link', { name: 'Revenir au tableau de bord' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});
