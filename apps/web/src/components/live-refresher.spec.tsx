// Tests de la relecture régulière de la page d'un direct.

// Rendu.
import { render } from '@testing-library/react';
// Composant testé.
import { LiveRefresher } from './live-refresher';

// Navigation de Next.js simulée.
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

// Visibilité de l'onglet, modifiable par les tests.
let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('relecture d’un direct', () => {
  // Statut qui peut changer : relecture à intervalle régulier.
  it('relit la page régulièrement tant que le direct peut changer', () => {
    render(<LiveRefresher active intervalMs={30_000} />);
    vi.advanceTimersByTime(29_000);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  // Replay disponible : plus rien à suivre.
  it('ne fait rien pour un statut définitif', () => {
    render(<LiveRefresher active={false} intervalMs={30_000} />);
    vi.advanceTimersByTime(120_000);
    expect(refresh).not.toHaveBeenCalled();
  });

  // Onglet caché : aucune requête, puis relecture au retour.
  it('attend que l’onglet soit visible', () => {
    render(<LiveRefresher active intervalMs={30_000} />);
    visibility = 'hidden';
    vi.advanceTimersByTime(90_000);
    expect(refresh).not.toHaveBeenCalled();
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  // Changement de page : la minuterie s'arrête.
  it('s’arrête quand on quitte la page', () => {
    const { unmount } = render(<LiveRefresher active intervalMs={30_000} />);
    unmount();
    vi.advanceTimersByTime(120_000);
    expect(refresh).not.toHaveBeenCalled();
  });
});
