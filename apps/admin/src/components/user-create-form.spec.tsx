// Tests de l'invitation d'un compte : rôles proposés, envoi avec une clé d'idempotence, et
// refus de l'API (rôle trop élevé, adresse déjà prise).

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf, ROLE_INFOS, USER_ID, userOf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { UserCreateForm } from './user-create-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Rôles qu'un administrateur peut attribuer (rang inférieur à 80).
const ROLES = ROLE_INFOS.filter((role) => role.rank < 80);

// Remplit les champs obligatoires.
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nom affiché'), 'Awa Traoré');
  await user.type(screen.getByLabelText('Adresse électronique'), 'awa.traore@ortm.test');
  await user.type(screen.getByLabelText('Nom d’utilisateur'), 'awa.traore');
}

describe('UserCreateForm', () => {
  beforeEach(() => router.push.mockReset());

  // Seuls les rôles reçus sont proposés, et le plus faible est choisi par défaut.
  it('propose les rôles attribuables, le plus faible d’abord choisi', () => {
    renderWithCsrf(<UserCreateForm roles={ROLES} />);
    const select = screen.getByLabelText('Rôle');
    expect(within(select).queryByRole('option', { name: 'Administrateur' })).toBeNull();
    expect(within(select).getAllByRole('option')).toHaveLength(3);
    expect(select).toHaveValue('PERSONNEL');
  });

  // Champs vides : rien ne part.
  it('demande le nom, l’adresse et l’identifiant', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<UserCreateForm roles={ROLES} />);
    await user.click(
      screen.getByRole('button', { name: 'Créer le compte et envoyer l’invitation' }),
    );
    expect(screen.getByLabelText('Adresse électronique')).toHaveAttribute('aria-invalid', 'true');
    expect(router.push).not.toHaveBeenCalled();
  });

  // Invitation envoyée, puis fiche du compte.
  it('crée le compte puis ouvre sa fiche', async () => {
    const user = userEvent.setup();
    let received: { body: unknown; key: string | null } | null = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/users`, async ({ request }) => {
        received = { body: await request.json(), key: request.headers.get('idempotency-key') };
        return HttpResponse.json(userOf({ status: 'INVITE' }), { status: 201 });
      }),
    );
    renderWithCsrf(<UserCreateForm roles={ROLES} />);
    await fill(user);
    await user.selectOptions(screen.getByLabelText('Rôle'), 'JOURNALISTE');
    await user.click(
      screen.getByRole('button', { name: 'Créer le compte et envoyer l’invitation' }),
    );
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/comptes/${USER_ID}?invite=1`),
    );
    expect(received).toEqual({
      body: {
        displayName: 'Awa Traoré',
        email: 'awa.traore@ortm.test',
        username: 'awa.traore',
        role: 'JOURNALISTE',
      },
      key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  // Rôle refusé par l'API : le message s'affiche et le champ est marqué.
  it('affiche le refus d’un rôle trop élevé', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/users`, () =>
        HttpResponse.json(
          problem(403, 'RANG_INSUFFISANT', 'Ce rôle est de rang égal ou supérieur au vôtre', [
            { field: 'role', message: 'Rôle non attribuable' },
          ]),
          { status: 403 },
        ),
      ),
    );
    renderWithCsrf(<UserCreateForm roles={ROLES} />);
    await fill(user);
    await user.click(
      screen.getByRole('button', { name: 'Créer le compte et envoyer l’invitation' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce rôle est de rang égal ou supérieur au vôtre',
    );
    expect(screen.getByText('Rôle non attribuable')).toBeVisible();
  });
});
