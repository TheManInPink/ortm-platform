// Tests du formulaire des communiqués : champs obligatoires, création avec une clé
// d'idempotence, modification par PUT, et refus de l'API affiché.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { COMMUNIQUE_ID, communiqueOf, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { CommuniqueForm } from './communique-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

describe('CommuniqueForm', () => {
  beforeEach(() => router.push.mockReset());

  // Champs vides : rien ne part.
  it('demande un titre et la date de la séance', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<CommuniqueForm />);
    await user.click(screen.getByRole('button', { name: 'Créer le communiqué' }));
    expect(screen.getByLabelText('Titre')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Date de la séance')).toHaveAttribute('aria-invalid', 'true');
    expect(router.push).not.toHaveBeenCalled();
  });

  // Création : POST avec clé d'idempotence, puis fiche du communiqué.
  it('crée le communiqué puis ouvre sa fiche', async () => {
    const user = userEvent.setup();
    let received: { body: unknown; key: string | null } | null = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/communiques`, async ({ request }) => {
        received = { body: await request.json(), key: request.headers.get('idempotency-key') };
        return HttpResponse.json(communiqueOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<CommuniqueForm />);
    await user.type(screen.getByLabelText('Titre'), 'Conseil des ministres du 9 décembre 2026');
    await user.type(screen.getByLabelText('Date de la séance'), '2026-12-09');
    await user.type(screen.getByLabelText(/^Texte/), '<p>Le Conseil s’est réuni.</p>');
    await user.click(screen.getByRole('button', { name: 'Créer le communiqué' }));
    await vi.waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/communiques/${COMMUNIQUE_ID}?enregistre=1`),
    );
    expect(received).toEqual({
      body: {
        title: 'Conseil des ministres du 9 décembre 2026',
        sessionDate: '2026-12-09',
        body: '<p>Le Conseil s’est réuni.</p>',
        documentId: null,
        status: 'BROUILLON',
      },
      key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  // Modification : PUT du communiqué entier, puis message.
  it('remplace le communiqué existant', async () => {
    const user = userEvent.setup();
    let method: string | null = null;
    server.use(
      http.put(`${BFF}/bff/api/admin/communiques/${COMMUNIQUE_ID}`, ({ request }) => {
        method = request.method;
        return HttpResponse.json(communiqueOf({ status: 'PUBLIE' }));
      }),
    );
    renderWithCsrf(<CommuniqueForm communique={communiqueOf()} />);
    await user.selectOptions(screen.getByLabelText('Statut'), 'PUBLIE');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Communiqué enregistré.');
    expect(method).toBe('PUT');
    expect(screen.getByLabelText('Statut')).toHaveValue('PUBLIE');
  });

  // Permission retirée pendant la saisie : le refus de l'API s'affiche tel quel.
  it('affiche le refus de l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.put(`${BFF}/bff/api/admin/communiques/${COMMUNIQUE_ID}`, () =>
        HttpResponse.json(problem(403, 'INTERDIT', 'Permission requise : communique:manage'), {
          status: 403,
        }),
      ),
    );
    renderWithCsrf(<CommuniqueForm communique={communiqueOf()} />);
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Permission requise : communique:manage',
    );
  });
});
