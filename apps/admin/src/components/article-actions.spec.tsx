// Tests des boutons d'action éditoriale : boutons affichés selon les droits, action directe,
// confirmation des actions destructives, motif obligatoire, conflit 409 et suppression.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Règles du domaine, pour calculer les boutons comme la page serveur.
import { allowedArticleActions } from '@ortm/domain';
// Outils communs des tests.
import { ARTICLE_ID, articleOf, meOf, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, holdResponse, server } from '../../test/msw';
// Acteur du domaine.
import { toActor } from '../lib/labels';
// Élément testé.
import { ArticleActions } from './article-actions';

// Faux routeur de Next.js.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Adresse des actions de l'article de test.
const TRANSITIONS = `${BFF}/bff/api/admin/articles/${ARTICLE_ID}/transitions`;

// Requêtes reçues par le faux BFF.
let received: { body: unknown; key: string | null }[];

// Faux BFF qui accepte toutes les actions.
function acceptTransitions() {
  server.use(
    http.post(TRANSITIONS, async ({ request }) => {
      received.push({
        body: await request.json(),
        key: request.headers.get('idempotency-key'),
      });
      return HttpResponse.json(articleOf({ version: 4 }));
    }),
  );
}

describe('ArticleActions', () => {
  // Chaque test repart de zéro.
  beforeEach(() => {
    received = [];
    router.push.mockReset();
    router.refresh.mockReset();
  });

  // Boutons selon /auth/me et availableActions.
  it('montre seulement les actions permises à la personne', () => {
    // Un éditeur devant un article en relecture.
    const article = articleOf({ status: 'EN_RELECTURE' });
    const actions = allowedArticleActions(toActor(meOf('EDITEUR')), article);
    renderWithCsrf(
      <ArticleActions article={article} actions={actions} canDelete={false} blocked={false} />,
    );
    expect(screen.getByRole('button', { name: 'Approuver' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Demander une correction' })).toBeVisible();
    // Un éditeur ne publie pas.
    expect(screen.queryByRole('button', { name: 'Publier maintenant' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
  });

  // Aucune action possible : rien n'est affiché.
  it('n’affiche rien quand aucune action n’est permise', () => {
    const { container } = renderWithCsrf(
      <ArticleActions article={articleOf()} actions={[]} canDelete={false} blocked={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  // Action directe : un clic suffit, avec la version et une clé d'idempotence.
  it('soumet l’article en un clic puis relit la page', async () => {
    const user = userEvent.setup();
    acceptTransitions();
    renderWithCsrf(
      <ArticleActions
        article={articleOf()}
        actions={['SOUMETTRE']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Soumettre à la relecture' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'L’article est envoyé en relecture.',
    );
    expect(received).toEqual([
      { body: { action: 'SOUMETTRE', version: 3 }, key: expect.any(String) },
    ]);
    expect(router.refresh).toHaveBeenCalled();
  });

  // La page relue n'offre plus aucune action à l'autrice : la confirmation doit rester. Le
  // parcours Playwright a trouvé ce cas, où le message disparaissait avec le bloc.
  it('garde la confirmation quand la page relue n’offre plus d’action', async () => {
    const user = userEvent.setup();
    acceptTransitions();
    const { rerender } = renderWithCsrf(
      <ArticleActions
        article={articleOf()}
        actions={['SOUMETTRE']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Soumettre à la relecture' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // Ce que renvoie la page serveur après router.refresh().
    rerender(
      <ArticleActions
        article={articleOf({ status: 'EN_RELECTURE', version: 4 })}
        actions={[]}
        canDelete={false}
        blocked={false}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('L’article est envoyé en relecture.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  // Action destructive : confirmation, et motif obligatoire.
  it('demande un motif et une confirmation avant d’archiver', async () => {
    const user = userEvent.setup();
    acceptTransitions();
    renderWithCsrf(
      <ArticleActions
        article={articleOf()}
        actions={['ARCHIVER']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Archiver' }));
    // Fenêtre d'alerte.
    const dialog = screen.getByRole('alertdialog', { name: 'Archiver cet article ?' });
    // Sans motif : refusé avant l'envoi.
    await user.click(within(dialog).getByRole('button', { name: 'Archiver' }));
    expect(await within(dialog).findByText('Champ obligatoire')).toBeVisible();
    expect(received).toHaveLength(0);
    // Avec un motif.
    await user.type(within(dialog).getByLabelText('Motif'), 'Doublon');
    await user.click(within(dialog).getByRole('button', { name: 'Archiver' }));
    await waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]?.body).toEqual({ action: 'ARCHIVER', version: 3, reason: 'Doublon' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  // Annuler ne change rien.
  it('n’envoie rien quand on annule la confirmation', async () => {
    const user = userEvent.setup();
    acceptTransitions();
    renderWithCsrf(<ArticleActions article={articleOf()} actions={[]} canDelete blocked={false} />);
    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Supprimer cet article ?' });
    await user.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(received).toHaveLength(0);
  });

  // Suppression confirmée : retour à la liste.
  it('supprime l’article après confirmation', async () => {
    const user = userEvent.setup();
    let deleted = false;
    server.use(
      http.delete(`${BFF}/bff/api/admin/articles/${ARTICLE_ID}`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithCsrf(<ArticleActions article={articleOf()} actions={[]} canDelete blocked={false} />);
    await user.click(screen.getByRole('button', { name: 'Supprimer' }));
    await user.click(screen.getByRole('button', { name: 'Supprimer définitivement' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/articles?supprime=1'));
    expect(deleted).toBe(true);
  });

  // Planification : la date saisie part en ISO 8601.
  it('envoie la date de planification au format ISO', async () => {
    const user = userEvent.setup();
    acceptTransitions();
    renderWithCsrf(
      <ArticleActions
        article={articleOf({ status: 'APPROUVE' })}
        actions={['PLANIFIER']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Planifier la publication' }));
    const dialog = screen.getByRole('dialog', { name: 'Planifier la publication' });
    await user.type(
      within(dialog).getByLabelText('Date et heure de publication'),
      '2099-01-15T08:30',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Planifier' }));
    await waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]?.body).toEqual({
      action: 'PLANIFIER',
      version: 3,
      scheduledAt: new Date('2099-01-15T08:30').toISOString(),
    });
  });

  // Conflit 409 : fenêtre qui propose de recharger.
  it('propose de recharger quand le statut a changé entre-temps', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(TRANSITIONS, () =>
        HttpResponse.json(
          problem(409, 'VERSION_OBSOLETE', 'L’article a changé depuis votre lecture.'),
          { status: 409 },
        ),
      ),
    );
    renderWithCsrf(
      <ArticleActions
        article={articleOf()}
        actions={['SOUMETTRE']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Soumettre à la relecture' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'L’article a changé entre-temps',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Recharger l’article' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  // Article incomplet : l'API dit ce qui manque.
  it('liste ce qui manque quand l’API refuse l’action', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(TRANSITIONS, () =>
        HttpResponse.json(
          problem(422, 'ARTICLE_INCOMPLET', 'L’article n’est pas prêt pour la relecture.', [
            { field: 'excerpt', message: 'Le chapeau est obligatoire.' },
          ]),
          { status: 422 },
        ),
      ),
    );
    renderWithCsrf(
      <ArticleActions
        article={articleOf()}
        actions={['SOUMETTRE']}
        canDelete={false}
        blocked={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Soumettre à la relecture' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('L’article n’est pas prêt pour la relecture.');
    expect(alert).toHaveTextContent('Le chapeau est obligatoire.');
  });

  // Boutons désactivés pendant l'envoi, et tant que le formulaire n'est pas enregistré.
  it('désactive les boutons pendant l’envoi ou avec des modifications en attente', async () => {
    const user = userEvent.setup();
    // La réponse attend le signal du test.
    const response = holdResponse();
    server.use(
      http.post(TRANSITIONS, async () => {
        await response.held;
        return HttpResponse.json(articleOf({ version: 4 }));
      }),
    );
    const { rerender } = renderWithCsrf(
      <ArticleActions article={articleOf()} actions={['SOUMETTRE']} canDelete={false} blocked />,
    );
    // Modifications en attente.
    expect(screen.getByRole('button', { name: 'Soumettre à la relecture' })).toBeDisabled();
    // Plus rien en attente.
    rerender(
      <ArticleActions
        article={articleOf()}
        actions={['SOUMETTRE']}
        canDelete={false}
        blocked={false}
      />,
    );
    const button = screen.getByRole('button', { name: 'Soumettre à la relecture' });
    await user.click(button);
    // Pendant l'envoi.
    expect(button).toBeDisabled();
    // La réponse peut maintenant arriver.
    response.release();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
