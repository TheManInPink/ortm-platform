// Tests de l'horloge de l'en-tête.

// Rendu et requêtes.
import { act, render, screen } from '@testing-library/react';
// Rendu serveur, pour vérifier qu'aucune heure n'y est calculée.
import { renderToString } from 'react-dom/server';
// Composant testé.
import { LiveClock } from './live-clock';

// Horloge simulée.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T09:05:00'));
});
afterEach(() => vi.useRealTimers());

describe('horloge', () => {
  // Navigateur : date, heure et fuseau de l'appareil.
  it('affiche la date, l’heure et le fuseau du navigateur', () => {
    render(<LiveClock />);
    const clock = screen.getByTestId('horloge');
    expect(clock).toHaveTextContent('jeudi 10 décembre 2026');
    expect(clock).toHaveTextContent('09:05');
    expect(clock).toHaveTextContent(`fuseau ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  });

  // Le temps passe.
  it('avance d’elle-même', () => {
    render(<LiveClock />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByTestId('horloge')).toHaveTextContent('09:06');
  });

  // Serveur : rien, pour qu'une page en cache n'affiche jamais une heure figée.
  it('ne calcule aucune heure côté serveur', () => {
    const html = renderToString(<LiveClock />);
    expect(html).not.toContain('09:05');
    expect(html).toContain('aria-hidden="true"');
  });
});
