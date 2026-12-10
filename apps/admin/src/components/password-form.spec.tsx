// Tests du changement de mot de passe : confirmation, erreurs de l'API sous le bon champ, et
// suite du parcours quand le changement était obligatoire.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Navigation remplacée par une fonction espionne.
import { navigateTo } from '../lib/client/navigate';
// Élément testé.
import { PasswordForm } from './password-form';

// Le faux navigateur ne sait pas changer de page.
vi.mock('../lib/client/navigate', () => ({ navigateTo: vi.fn() }));

// Adresse du changement de mot de passe.
const PASSWORD = `${BFF}/bff/api/auth/password`;

// Remplit les trois champs.
async function fill(user: ReturnType<typeof userEvent.setup>, confirmation: string) {
  await user.type(screen.getByLabelText('Mot de passe actuel'), 'provisoire-123');
  await user.type(screen.getByLabelText('Nouveau mot de passe'), 'une phrase assez longue');
  await user.type(screen.getByLabelText('Nouveau mot de passe, encore'), confirmation);
}

describe('PasswordForm', () => {
  // Chaque test repart de zéro.
  beforeEach(() => vi.mocked(navigateTo).mockReset());

  // Validation : les deux saisies doivent être identiques.
  it('refuse une confirmation différente', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<PasswordForm required={false} next="/" />);
    await fill(user, 'une autre phrase longue');
    await user.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText('Les deux mots de passe ne sont pas identiques.')).toBeVisible();
  });

  // Validation : 12 caractères au moins (schéma de @ortm/domain).
  it('refuse un nouveau mot de passe trop court', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<PasswordForm required={false} next="/" />);
    await user.type(screen.getByLabelText('Mot de passe actuel'), 'provisoire-123');
    await user.type(screen.getByLabelText('Nouveau mot de passe'), 'court');
    await user.type(screen.getByLabelText('Nouveau mot de passe, encore'), 'court');
    await user.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText('12 caractères au minimum')).toBeVisible();
  });

  // Changement obligatoire : seule la paire de mots de passe part, puis on continue.
  it('envoie les mots de passe puis reprend le parcours', async () => {
    const user = userEvent.setup();
    let body: unknown = null;
    server.use(
      http.post(PASSWORD, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithCsrf(<PasswordForm required next="/articles" />);
    await fill(user, 'une phrase assez longue');
    await user.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/articles'));
    // La confirmation ne quitte pas le navigateur.
    expect(body).toEqual({
      currentPassword: 'provisoire-123',
      newPassword: 'une phrase assez longue',
    });
  });

  // Erreur rattachée à un champ.
  it('affiche sous le champ l’erreur du mot de passe actuel', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(PASSWORD, () =>
        HttpResponse.json(
          problem(400, 'MOT_DE_PASSE_ACTUEL', 'Mot de passe actuel incorrect', [
            { field: 'currentPassword', message: 'Mot de passe actuel incorrect' },
          ]),
          { status: 400 },
        ),
      ),
    );
    renderWithCsrf(<PasswordForm required={false} next="/" />);
    await fill(user, 'une phrase assez longue');
    await user.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText('Mot de passe actuel incorrect')).toBeVisible();
    expect(screen.getByLabelText('Mot de passe actuel')).toHaveAttribute('aria-invalid', 'true');
    // Pas de message général en double.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
