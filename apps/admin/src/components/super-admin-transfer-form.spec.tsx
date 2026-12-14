// Tests du transfert du rôle de Super-Admin : preuve d'identité demandée, refus de l'API
// affiché, et message quand personne ne peut recevoir le rôle.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf, USER_ID } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { SuperAdminTransferForm } from './super-admin-transfer-form';

// Destinataire possible.
const CANDIDATES = [{ id: USER_ID, displayName: 'Moussa Diarra', email: 'moussa@ortm.test' }];

describe('SuperAdminTransferForm', () => {
  // Aucun destinataire : explication au lieu du formulaire.
  it('explique pourquoi personne ne peut recevoir le rôle', () => {
    renderWithCsrf(<SuperAdminTransferForm candidates={[]} />);
    expect(screen.getByText(/Aucun compte ne peut recevoir le rôle/)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  // Mot de passe et code obligatoires.
  it('demande le mot de passe et le code', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<SuperAdminTransferForm candidates={CANDIDATES} />);
    await user.click(screen.getByRole('button', { name: 'Transférer le rôle' }));
    expect(screen.getByLabelText('Votre mot de passe')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Code de double authentification')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  // Code faux : refus de l'API affiché, rien d'autre ne se passe.
  it('affiche le refus de l’API', async () => {
    const user = userEvent.setup();
    let received: unknown = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/super-admin/transfer`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(problem(401, 'REAUTH_ECHEC', 'Mot de passe ou code incorrect'), {
          status: 401,
        });
      }),
    );
    renderWithCsrf(<SuperAdminTransferForm candidates={CANDIDATES} />);
    await user.type(screen.getByLabelText('Votre mot de passe'), 'mot-de-passe');
    await user.type(screen.getByLabelText('Code de double authentification'), '123456');
    await user.click(screen.getByRole('button', { name: 'Transférer le rôle' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mot de passe ou code incorrect');
    expect(received).toEqual({ targetUserId: USER_ID, password: 'mot-de-passe', otp: '123456' });
  });
});
