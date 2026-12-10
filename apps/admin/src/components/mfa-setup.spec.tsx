// Tests de l'activation de la double authentification : QR code et clé, code refusé, puis
// codes de secours et bouton « Continuer » bloqué tant qu'ils ne sont pas rangés.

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
import { MfaSetup } from './mfa-setup';

// Le faux navigateur ne sait pas changer de page.
vi.mock('../lib/client/navigate', () => ({ navigateTo: vi.fn() }));

// Secret de test en base32.
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
// Codes de secours renvoyés par l'API.
const CODES = Array.from({ length: 10 }, (_, index) => `abcde-1234${index}`);

describe('MfaSetup', () => {
  // Chaque test repart de zéro.
  beforeEach(() => vi.mocked(navigateTo).mockReset());

  // Parcours complet.
  it('active la protection et montre les codes de secours', async () => {
    const user = userEvent.setup();
    let sentOtp: unknown = null;
    server.use(
      http.post(`${BFF}/bff/api/auth/mfa/setup`, () =>
        HttpResponse.json({
          secret: SECRET,
          otpauthUrl: `otpauth://totp/ORTM:admin?secret=${SECRET}&issuer=ORTM`,
        }),
      ),
      http.post(`${BFF}/bff/api/auth/mfa/enable`, async ({ request }) => {
        sentOtp = await request.json();
        return HttpResponse.json({ recoveryCodes: CODES });
      }),
    );
    renderWithCsrf(<MfaSetup next="/articles" />);
    // Étape 1 : préparation.
    await user.click(screen.getByRole('button', { name: 'Configurer la double authentification' }));
    // QR code produit dans le navigateur, et clé lisible groupée par 4.
    const qr = await screen.findByRole('img', { name: /QR code/ });
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(screen.getByTestId('cle-mfa')).toHaveTextContent('JBSW Y3DP EHPK 3PXP');
    // Étape 2 : premier code.
    await user.type(screen.getByLabelText('Code affiché par l’application'), '123456');
    await user.click(screen.getByRole('button', { name: 'Activer' }));
    // Étape 3 : les dix codes.
    expect(await screen.findByRole('heading', { name: 'Vos codes de secours' })).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    expect(sentOtp).toEqual({ otp: '123456' });
    // « Continuer » reste bloqué tant que la case n'est pas cochée.
    const next = screen.getByRole('button', { name: 'Continuer' });
    expect(next).toBeDisabled();
    await user.click(screen.getByLabelText('J’ai rangé ces codes en lieu sûr.'));
    await user.click(next);
    expect(navigateTo).toHaveBeenCalledWith('/articles');
  });

  // Validation : le code fait au moins 6 caractères.
  it('refuse un code trop court sans appeler le serveur', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.post(`${BFF}/bff/api/auth/mfa/setup`, () =>
        HttpResponse.json({ secret: SECRET, otpauthUrl: `otpauth://totp/x?secret=${SECRET}` }),
      ),
      http.post(`${BFF}/bff/api/auth/mfa/enable`, () => {
        calls += 1;
        return HttpResponse.json({ recoveryCodes: CODES });
      }),
    );
    renderWithCsrf(<MfaSetup next="/" />);
    await user.click(screen.getByRole('button', { name: 'Configurer la double authentification' }));
    await user.type(await screen.findByLabelText('Code affiché par l’application'), '123');
    await user.click(screen.getByRole('button', { name: 'Activer' }));
    expect(await screen.findByText('6 caractères au minimum')).toBeVisible();
    expect(calls).toBe(0);
  });

  // Erreur : code refusé par l'API, champ vidé.
  it('affiche l’erreur quand le code est refusé', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/auth/mfa/setup`, () =>
        HttpResponse.json({ secret: SECRET, otpauthUrl: `otpauth://totp/x?secret=${SECRET}` }),
      ),
      http.post(`${BFF}/bff/api/auth/mfa/enable`, () =>
        HttpResponse.json(problem(400, 'CODE_INVALIDE', 'Code invalide ou expiré'), {
          status: 400,
        }),
      ),
    );
    renderWithCsrf(<MfaSetup next="/" />);
    await user.click(screen.getByRole('button', { name: 'Configurer la double authentification' }));
    const field = await screen.findByLabelText('Code affiché par l’application');
    await user.type(field, '000000');
    await user.click(screen.getByRole('button', { name: 'Activer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code invalide ou expiré');
    await waitFor(() => expect(field).toHaveValue(''));
  });
});
