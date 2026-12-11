// Tests du bandeau « À LA UNE » : pause, accessibilité de la copie qui sert à boucler.

// Rendu, requêtes et clics.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Composant testé.
import { Ticker } from './ticker';

// Titres de test.
const items = [
  { slug: 'budget', title: 'Le budget adopté' },
  { slug: 'pluies', title: 'Premières pluies à Kayes' },
];

describe('bandeau À LA UNE', () => {
  // Rien à faire défiler.
  it('n’affiche rien sans titre', () => {
    const { container } = render(<Ticker items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  // Une seule lecture des titres pour les lecteurs d'écran et le clavier.
  it('cache la copie de boucle aux lecteurs d’écran et au clavier', () => {
    render(<Ticker items={items} />);
    const section = screen.getByRole('region', { name: 'À LA UNE' });
    // Une seule liste visible des technologies d'assistance.
    expect(within(section).getAllByRole('list')).toHaveLength(1);
    expect(within(section).getByRole('link', { name: 'Le budget adopté' })).toHaveAttribute(
      'href',
      '/articles/budget',
    );
    // La copie existe, mais hors de l'arbre d'accessibilité et de la tabulation.
    const hidden = section.querySelector('ul[aria-hidden="true"]');
    expect(hidden).not.toBeNull();
    for (const link of hidden?.querySelectorAll('a') ?? [])
      expect(link).toHaveAttribute('tabindex', '-1');
  });

  // Bouton pause, utilisable au clavier.
  it('met le défilement en pause et le relance', async () => {
    const user = userEvent.setup();
    render(<Ticker items={items} />);
    const strip = screen.getByTestId('bande-defilante');
    expect(strip).toHaveAttribute('data-paused', 'false');
    // Pause au clavier : Tab jusqu'au bouton, puis Entrée.
    await user.tab();
    expect(screen.getByRole('button', { name: /Mettre en pause/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(strip).toHaveAttribute('data-paused', 'true');
    // Le libellé change pour dire ce que fera le prochain appui.
    await user.click(screen.getByRole('button', { name: /Reprendre le défilement/ }));
    expect(strip).toHaveAttribute('data-paused', 'false');
  });
});
