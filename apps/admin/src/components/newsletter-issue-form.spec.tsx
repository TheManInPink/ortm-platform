// Tests du formulaire d'un numéro de la lettre d'information : champs obligatoires, confirmation
// avant l'envoi (qui ne s'annule pas), envoi et erreur de l'API.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import { problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, server } from '../../test/msw';
// Élément testé.
import { NewsletterIssueForm } from './newsletter-issue-form';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Numéro renvoyé par l'API.
const ISSUE = {
  id: '0193f5a4-0000-7000-8000-0000000000a7',
  subject: 'La semaine de l’ORTM',
  body: 'Bonjour',
  createdBy: 'Compte admin',
  createdAt: '2026-12-14T08:00:00.000Z',
  preparedAt: null,
  completedAt: null,
  recipientCount: null,
  sent: 0,
  pending: 0,
  failed: 0,
  status: 'PREPARATION',
};

// Remplit le formulaire et demande l'envoi.
async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Objet'), ISSUE.subject);
  await user.type(screen.getByLabelText('Texte'), ISSUE.body);
  await user.click(screen.getByRole('button', { name: 'Envoyer aux abonnés' }));
}

describe('NewsletterIssueForm', () => {
  beforeEach(() => router.refresh.mockReset());

  // Rien n'est envoyé sans objet ni texte.
  it('exige un objet et un texte', async () => {
    const user = userEvent.setup();
    renderWithCsrf(<NewsletterIssueForm confirmed={3} />);
    await user.click(screen.getByRole('button', { name: 'Envoyer aux abonnés' }));
    expect(await screen.findAllByText('Champ obligatoire')).toHaveLength(2);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  // Confirmation avec le nombre d'abonnés, puis envoi.
  it('demande une confirmation puis envoie le numéro', async () => {
    const user = userEvent.setup();
    let received: unknown = null;
    server.use(
      http.post(`${BFF}/bff/api/admin/newsletter/issues`, async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(ISSUE, { status: 202 });
      }),
    );
    renderWithCsrf(<NewsletterIssueForm confirmed={3} />);
    await fill(user);
    // La fenêtre annonce les destinataires ; rien n'est parti.
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('3 abonnés confirmés');
    expect(received).toBeNull();
    // Confirmation.
    await user.click(screen.getByRole('button', { name: 'Confirmer l’envoi' }));
    expect(await screen.findByRole('status')).toHaveTextContent('part vers les abonnés');
    expect(received).toEqual({ subject: ISSUE.subject, body: ISSUE.body });
    expect(router.refresh).toHaveBeenCalled();
    // Formulaire vidé.
    expect(screen.getByLabelText('Objet')).toHaveValue('');
  });

  // Annulation : rien ne part.
  it('n’envoie rien si on annule', async () => {
    const user = userEvent.setup();
    const sent = vi.fn();
    server.use(
      http.post(`${BFF}/bff/api/admin/newsletter/issues`, () => {
        sent();
        return HttpResponse.json(ISSUE, { status: 202 });
      }),
    );
    renderWithCsrf(<NewsletterIssueForm confirmed={1} />);
    await fill(user);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('1 abonné confirmé');
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).not.toHaveBeenCalled();
    // La saisie est gardée.
    expect(screen.getByLabelText('Objet')).toHaveValue(ISSUE.subject);
  });

  // Refus de l'API.
  it('affiche l’erreur de l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/newsletter/issues`, () =>
        HttpResponse.json(problem(403, 'INTERDIT', 'Action non autorisée'), { status: 403 }),
      ),
    );
    renderWithCsrf(<NewsletterIssueForm confirmed={2} />);
    await fill(user);
    await user.click(await screen.findByRole('button', { name: 'Confirmer l’envoi' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Action non autorisée');
  });
});
