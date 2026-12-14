// Tests des actions sur un compte : renvoi de l'invitation pour un compte pas encore activé,
// et suppression après une confirmation.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf, USER_ID, userOf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { UserActions } from './user-actions';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

describe('UserActions', () => {
  beforeEach(() => router.push.mockReset());

  // Compte actif : rien à renvoyer.
  it('ne propose le renvoi que pour un compte invité', () => {
    renderWithCsrf(<UserActions user={userOf()} />);
    expect(screen.queryByRole('button', { name: 'Renvoyer l’invitation' })).toBeNull();
  });

  // Nouvelle invitation.
  it('renvoie l’invitation', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/users/${USER_ID}/invitation`, () =>
        HttpResponse.json({ message: 'Invitation envoyée' }, { status: 202 }),
      ),
    );
    renderWithCsrf(<UserActions user={userOf({ status: 'INVITE' })} />);
    await user.click(screen.getByRole('button', { name: 'Renvoyer l’invitation' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Nouvelle invitation envoyée à awa.traore@ortm.test.',
    );
  });

  // Suppression : confirmation, puis retour à la liste.
  it('supprime le compte après confirmation', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.delete(`${BFF}/bff/api/admin/users/${USER_ID}`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithCsrf(<UserActions user={userOf()} />);
    await user.click(screen.getByRole('button', { name: 'Supprimer le compte' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Supprimer le compte de Awa Traoré ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith('/comptes?supprime=1'));
    expect(deleted).toBe(true);
  });

  // Refus : la fenêtre se ferme et le message s'affiche.
  it('affiche le refus de l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.delete(`${BFF}/bff/api/admin/users/${USER_ID}`, () =>
        HttpResponse.json(
          problem(403, 'RANG_INSUFFISANT', 'Ce compte est de rang égal ou supérieur au vôtre'),
          { status: 403 },
        ),
      ),
    );
    renderWithCsrf(<UserActions user={userOf()} />);
    await user.click(screen.getByRole('button', { name: 'Supprimer le compte' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('rang égal ou supérieur');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
