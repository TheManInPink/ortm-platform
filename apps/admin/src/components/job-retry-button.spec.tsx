// Tests du bouton de relance d'une tâche abandonnée : appel de l'API, page relue, et refus
// affiché (tâche déjà relancée par quelqu'un d'autre).

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { JobRetryButton } from './job-retry-button';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Tâche abandonnée de test.
const JOB = {
  id: '0193f5a4-0000-4000-8000-0000000000b9',
  queue: 'lettre-envoi' as const,
  label: 'Envoi de la lettre d’information',
};
// Adresse de relance.
const URL = `${BFF}/bff/api/admin/jobs/lettre-envoi/${JOB.id}/retry`;

describe('JobRetryButton', () => {
  beforeEach(() => router.refresh.mockReset());

  it('relance la tâche et relit la page', async () => {
    const user = userEvent.setup();
    const called = vi.fn();
    server.use(
      http.post(URL, () => {
        called();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithCsrf(<JobRetryButton job={JOB} />);
    // Le nom accessible dit quelle tâche est relancée.
    await user.click(
      screen.getByRole('button', {
        name: 'Relancer la tâche « Envoi de la lettre d’information »',
      }),
    );
    await vi.waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(called).toHaveBeenCalledTimes(1);
  });

  it('affiche le refus de l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(URL, () =>
        HttpResponse.json(problem(409, 'TACHE_NON_ECHOUEE', 'Cette tâche n’est pas en échec'), {
          status: 409,
        }),
      ),
    );
    renderWithCsrf(<JobRetryButton job={JOB} />);
    await user.click(screen.getByRole('button', { name: /Relancer/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette tâche n’est pas en échec');
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
