// Tests de la régie d'un direct : relecture régulière de l'état, clé affichée à la demande et
// copiée, commandes avec confirmation, refus de l'API et alerte des 12 heures.

// Lecture de la page et simulation des actions de l'utilisateur.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { LIVE_ID, liveOf, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { LiveControlRoom, POLL_MS } from './live-control-room';

// Adresses du faux BFF.
const LIVE = `${BFF}/bff/api/admin/lives/${LIVE_ID}`;

// Heure fixe des tests.
const NOW = new Date('2026-12-20T10:00:00.000Z').getTime();

describe('LiveControlRoom', () => {
  // Les minuteries réelles reviennent après chaque test.
  afterEach(() => vi.useRealTimers());

  // État relu toutes les 10 secondes, sans recharger la page.
  it('relit l’état du direct régulièrement', async () => {
    // Fausses minuteries, mais les promesses avancent normalement.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    server.use(
      http.get(LIVE, () => {
        reads += 1;
        return HttpResponse.json(liveOf({ status: 'EN_TEST' }));
      }),
    );
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate serverNow={NOW} />);
    expect(screen.getByTestId('statut-direct')).toHaveTextContent('Planifié');
    // Dix secondes plus tard, le nouveau statut est affiché.
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await waitFor(() => expect(screen.getByTestId('statut-direct')).toHaveTextContent('En test'));
    expect(reads).toBe(1);
  });

  // Clé demandée seulement au clic, puis copiée.
  it('affiche la clé à la demande et la copie', async () => {
    const user = userEvent.setup();
    let asked = 0;
    server.use(
      http.get(`${LIVE}/ingest`, () => {
        asked += 1;
        return HttpResponse.json({
          serverUrl: 'rtmp://simulation.invalid/live',
          streamKey: 'cle-secrete-123',
        });
      }),
    );
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate serverNow={NOW} />);
    // Rien n'est demandé tant qu'on ne clique pas.
    expect(asked).toBe(0);
    expect(screen.queryByLabelText('Clé de diffusion')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Afficher la clé de diffusion' }));
    expect(await screen.findByLabelText('Clé de diffusion')).toHaveValue('cle-secrete-123');
    expect(screen.getByLabelText('Adresse du serveur')).toHaveValue(
      'rtmp://simulation.invalid/live',
    );
    // Copie dans le presse-papiers (celui de user-event).
    await user.click(screen.getByRole('button', { name: 'Copier la clé' }));
    expect(await navigator.clipboard.readText()).toBe('cle-secrete-123');
    expect(screen.getByRole('status')).toHaveTextContent('Clé copiée.');
    // Masquer retire la clé de la page.
    await user.click(screen.getByRole('button', { name: 'Masquer la clé' }));
    expect(screen.queryByLabelText('Clé de diffusion')).not.toBeInTheDocument();
    expect(asked).toBe(1);
  });

  // Sans le droit d'opérer : ni clé ni commandes.
  it('ne montre ni clé ni commandes sans le droit d’opérer', () => {
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate={false} serverNow={NOW} />);
    expect(screen.queryByRole('button', { name: /clé/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Démarrer le direct' })).not.toBeInTheDocument();
  });

  // Commande directe (test) et commande confirmée (démarrer).
  it('lance le test, puis démarre le direct après confirmation', async () => {
    const user = userEvent.setup();
    const sent: string[] = [];
    server.use(
      http.post(`${LIVE}/test`, () => {
        sent.push('test');
        return HttpResponse.json(liveOf({ status: 'EN_TEST' }));
      }),
      http.post(`${LIVE}/start`, () => {
        sent.push('start');
        return HttpResponse.json(
          liveOf({ status: 'EN_DIRECT', isLive: true, startedAt: '2026-12-20T10:00:00.000Z' }),
        );
      }),
    );
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate serverNow={NOW} />);
    // Le test part au premier clic.
    await user.click(screen.getByRole('button', { name: 'Lancer le test privé' }));
    expect(await screen.findByText(/Le test privé a commencé/)).toBeVisible();
    expect(screen.getByTestId('statut-direct')).toHaveTextContent('En test privé');
    // Démarrer demande une confirmation.
    await user.click(screen.getByRole('button', { name: 'Démarrer le direct' }));
    const dialog = screen.getByRole('dialog', { name: 'Démarrer le direct ?' });
    expect(sent).toEqual(['test']);
    await user.click(within(dialog).getByRole('button', { name: 'Démarrer' }));
    expect(await screen.findByText(/Le direct a commencé/)).toBeVisible();
    expect(screen.getByTestId('statut-direct')).toHaveTextContent('En direct');
    expect(sent).toEqual(['test', 'start']);
    // En direct : seule la fin est proposée.
    expect(screen.getByRole('button', { name: 'Terminer le direct' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Annuler le direct' })).not.toBeInTheDocument();
  });

  // Annulation : fenêtre d'alerte, et « Retour » n'envoie rien.
  it('demande confirmation avant d’annuler', async () => {
    const user = userEvent.setup();
    let cancelled = false;
    server.use(
      http.post(`${LIVE}/cancel`, () => {
        cancelled = true;
        return HttpResponse.json(liveOf({ status: 'ANNULE' }));
      }),
    );
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate serverNow={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Annuler le direct' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Annuler ce direct ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Retour' }));
    expect(cancelled).toBe(false);
    // Cette fois on confirme.
    await user.click(screen.getByRole('button', { name: 'Annuler le direct' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler le direct' }),
    );
    expect(await screen.findByText('Le direct est annulé.')).toBeVisible();
    expect(cancelled).toBe(true);
    // Plus aucune commande ni clé.
    expect(screen.queryByRole('button', { name: /direct/ })).not.toBeInTheDocument();
  });

  // Refus de l'API : message clair, état relu.
  it('affiche le refus de l’API et relit l’état', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${LIVE}/test`, () =>
        HttpResponse.json(problem(409, 'FLUX_ABSENT', 'Aucune image reçue : démarrez l’encodeur'), {
          status: 409,
        }),
      ),
      http.get(LIVE, () => HttpResponse.json(liveOf())),
    );
    renderWithCsrf(<LiveControlRoom initialLive={liveOf()} canOperate serverNow={NOW} />);
    await user.click(screen.getByRole('button', { name: 'Lancer le test privé' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Aucune image reçue : démarrez l’encodeur',
    );
  });

  // Alerte des 12 heures.
  it('prévient quand le direct approche de 12 heures', () => {
    const startedAt = new Date(NOW - 11.75 * 60 * 60 * 1000).toISOString();
    renderWithCsrf(
      <LiveControlRoom
        initialLive={liveOf({ status: 'EN_DIRECT', isLive: true, startedAt })}
        canOperate
        serverNow={NOW}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Ce direct dure depuis 11 h 45.');
    expect(alert).toHaveTextContent('Au-delà de 12 heures, YouTube ne garde pas de replay');
  });

  // Problème signalé par la vérification automatique de l'API.
  it('montre le dernier problème signalé par l’API', () => {
    renderWithCsrf(
      <LiveControlRoom
        initialLive={liveOf({
          status: 'REPLAY_INDISPONIBLE',
          lastError: 'Le replay n’est plus lisible chez YouTube.',
        })}
        canOperate
        serverNow={NOW}
      />,
    );
    expect(screen.getByText('Le replay n’est plus lisible chez YouTube.')).toBeVisible();
    expect(screen.getByText('Ce direct n’évolue plus.')).toBeVisible();
  });
});
