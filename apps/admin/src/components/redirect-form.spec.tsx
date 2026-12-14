// Tests des redirections : adresse du nouveau site refusée dès la saisie, enregistrement,
// boucle refusée par l'API, et suppression après confirmation.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Éléments testés.
import { RedirectDeleteButton } from './redirect-delete-button';
import { RedirectForm } from './redirect-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Redirection de test.
const RULE = {
  id: '0193f5a4-0000-7000-8000-0000000000c9',
  fromPath: '/2023/05/ancien-article',
  toPath: '/articles/nouvel-article',
  permanent: true,
  createdAt: '2026-12-09T10:00:00.000Z',
};

describe('RedirectForm', () => {
  beforeEach(() => router.refresh.mockReset());

  // Une page du nouveau site passerait avant la redirection : refusée tout de suite.
  it('refuse une adresse du nouveau site', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<RedirectForm />);
    await user.type(screen.getByLabelText('Ancienne adresse'), '/direction/tarifs');
    await user.type(screen.getByLabelText('Nouvelle adresse'), '/articles/un-article');
    await user.click(screen.getByRole('button', { name: 'Enregistrer la redirection' }));
    expect(
      await screen.findByText('Cette adresse est déjà une page du nouveau site'),
    ).toBeVisible();
  });

  // Enregistrement définitif par défaut, puis liste relue.
  it('enregistre une redirection définitive', async () => {
    const user = userEvent.setup();
    let received: unknown = null;
    server.use(
      http.put(`${BFF}/bff/api/admin/redirects`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(RULE);
      }),
    );
    renderWithCsrf(<RedirectForm />);
    await user.type(screen.getByLabelText('Ancienne adresse'), RULE.fromPath);
    await user.type(screen.getByLabelText('Nouvelle adresse'), RULE.toPath);
    await user.click(screen.getByRole('button', { name: 'Enregistrer la redirection' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      '/2023/05/ancien-article renvoie maintenant vers /articles/nouvel-article.',
    );
    expect(received).toEqual({ fromPath: RULE.fromPath, toPath: RULE.toPath, permanent: true });
    expect(router.refresh).toHaveBeenCalled();
    // Formulaire vidé pour la suivante.
    expect(screen.getByLabelText('Ancienne adresse')).toHaveValue('');
  });

  // Boucle refusée par l'API.
  it('affiche le refus d’une boucle', async () => {
    const user = userEvent.setup();
    server.use(
      http.put(`${BFF}/bff/api/admin/redirects`, () =>
        HttpResponse.json(problem(400, 'BOUCLE', 'Cette redirection crée une boucle'), {
          status: 400,
        }),
      ),
    );
    renderWithCsrf(<RedirectForm />);
    await user.type(screen.getByLabelText('Ancienne adresse'), '/a');
    await user.type(screen.getByLabelText('Nouvelle adresse'), '/b');
    await user.click(screen.getByRole('button', { name: 'Enregistrer la redirection' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette redirection crée une boucle');
  });
});

describe('RedirectDeleteButton', () => {
  // Suppression confirmée, puis liste relue.
  it('supprime après confirmation', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.delete(`${BFF}/bff/api/admin/redirects/${RULE.id}`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithCsrf(<RedirectDeleteButton rule={RULE} />);
    await user.click(
      screen.getByRole('button', { name: 'Supprimer la redirection de /2023/05/ancien-article' }),
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Supprimer cette redirection ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Supprimer' }));
    await vi.waitFor(() => expect(deleted).toBe(true));
    await vi.waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});
