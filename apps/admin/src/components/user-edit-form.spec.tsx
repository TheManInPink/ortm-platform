// Tests de la modification d'un compte : rôle envoyé seulement s'il change, statut caché pour
// un compte invité, et refus d'un compte de rang égal ou supérieur.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf, ROLE_INFOS, USER_ID, userOf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { UserEditForm } from './user-edit-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Rôles proposés à un administrateur.
const ROLES = ROLE_INFOS.filter((role) => role.rank < 80).map(({ code, label }) => ({
  code,
  label,
}));

// Écoute l'envoi et renvoie le corps reçu.
function listen() {
  const received: { body: unknown } = { body: null };
  server.use(
    http.patch(`${BFF}/bff/api/admin/users/${USER_ID}`, async ({ request }) => {
      received.body = await request.json();
      return HttpResponse.json(userOf());
    }),
  );
  return received;
}

describe('UserEditForm', () => {
  // Rôle inchangé : pas envoyé (l'API revérifierait un rôle peut-être non attribuable).
  it('n’envoie pas le rôle quand il ne change pas', async () => {
    const user = userEvent.setup();
    const received = listen();
    renderWithCsrf(<UserEditForm user={userOf()} roles={ROLES} />);
    await user.clear(screen.getByLabelText('Fonction (facultative)'));
    await user.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Compte enregistré.');
    expect(received.body).toEqual({
      displayName: 'Awa Traoré',
      email: 'awa.traore@ortm.test',
      jobTitle: null,
      status: 'ACTIF',
    });
  });

  // Rôle et statut changés : envoyés.
  it('envoie le nouveau rôle et la suspension', async () => {
    const user = userEvent.setup();
    const received = listen();
    renderWithCsrf(<UserEditForm user={userOf()} roles={ROLES} />);
    await user.selectOptions(screen.getByLabelText('Rôle'), 'EDITEUR');
    await user.selectOptions(screen.getByLabelText('Statut'), 'SUSPENDU');
    await user.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));
    await screen.findByRole('status');
    expect(received.body).toMatchObject({ role: 'EDITEUR', status: 'SUSPENDU' });
  });

  // Compte invité : pas de statut à choisir, et pas de statut envoyé.
  it('ne propose pas de statut pour un compte invité', async () => {
    const user = userEvent.setup();
    const received = listen();
    renderWithCsrf(<UserEditForm user={userOf({ status: 'INVITE' })} roles={ROLES} />);
    expect(screen.queryByLabelText('Statut')).not.toBeInTheDocument();
    expect(screen.getByText(/Ce compte attend son activation/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));
    await screen.findByRole('status');
    expect(received.body).not.toHaveProperty('status');
  });

  // Compte devenu de rang égal entre-temps : refus de l'API affiché.
  it('affiche le refus RANG_INSUFFISANT', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${BFF}/bff/api/admin/users/${USER_ID}`, () =>
        HttpResponse.json(
          problem(403, 'RANG_INSUFFISANT', 'Ce compte est de rang égal ou supérieur au vôtre'),
          { status: 403 },
        ),
      ),
    );
    renderWithCsrf(<UserEditForm user={userOf()} roles={ROLES} />);
    await user.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce compte est de rang égal ou supérieur au vôtre',
    );
  });
});
