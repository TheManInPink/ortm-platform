// Tests du formulaire d'article : validation, création avec clé d'idempotence, modification
// avec la version, conflit 409, erreurs par champ, envoi bloqué pendant la requête et alerte
// avant de quitter la page.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Outils communs des tests.
import {
  ARTICLE_ID,
  articleOf,
  CATEGORY_ID,
  CSRF,
  problem,
  REGION_ID,
  renderWithCsrf,
} from '../../test/fixtures';
import { BFF, holdResponse, server } from '../../test/msw';
// Message de l'alerte de sortie.
import { LEAVE_MESSAGE } from '../lib/client/unsaved-changes';
// Élément testé.
import { ArticleForm } from './article-form';

// Faux routeur de Next.js, créé avant le remplacement du module.
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// Référentiels proposés.
const categories = [
  { id: CATEGORY_ID, name: 'Politique' },
  { id: '0193f5a4-0000-7000-8000-0000000000c2', name: 'Économie' },
];
const regions = [{ id: REGION_ID, name: 'Kayes' }];

// Requêtes reçues par le faux BFF.
let received: { method: string; body: unknown; key: string | null; csrf: string | null }[];

// Enregistre une requête reçue.
async function record(request: Request) {
  received.push({
    method: request.method,
    body: await request.json(),
    key: request.headers.get('idempotency-key'),
    csrf: request.headers.get('x-csrf-token'),
  });
}

describe('ArticleForm', () => {
  // Chaque test repart de zéro.
  beforeEach(() => {
    received = [];
    router.push.mockReset();
    router.refresh.mockReset();
  });
  // Les espions de window.confirm sont retirés.
  afterEach(() => vi.restoreAllMocks());

  // Validation avec le schéma de @ortm/domain : le titre est obligatoire.
  it('exige un titre et n’envoie rien sans lui', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/articles`, async ({ request }) => {
        await record(request);
        return HttpResponse.json(articleOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<ArticleForm categories={categories} regions={regions} />);
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByText('Champ obligatoire')).toBeVisible();
    expect(screen.getByLabelText('Titre')).toHaveAttribute('aria-invalid', 'true');
    expect(received).toHaveLength(0);
  });

  // Validation : six catégories, c'est une de trop.
  it('limite le nombre de catégories', async () => {
    const user = userEvent.setup();
    // Six catégories cochées.
    const many = Array.from({ length: 6 }, (_, index) => ({
      id: `0193f5a4-0000-7000-8000-00000000010${index}`,
      name: `Catégorie ${index}`,
    }));
    renderWithCsrf(<ArticleForm categories={many} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), 'Un titre');
    for (const category of many) await user.click(screen.getByLabelText(category.name));
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByText('5 choix au maximum')).toBeVisible();
  });

  // Création : POST avec clé d'idempotence et jeton, puis page du nouvel article.
  it('crée le brouillon puis ouvre sa page', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/articles`, async ({ request }) => {
        await record(request);
        return HttpResponse.json(articleOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<ArticleForm categories={categories} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), 'Crue du fleuve à Kayes');
    await user.type(screen.getByLabelText('Chapeau'), 'Le fleuve est sorti de son lit.');
    await user.selectOptions(screen.getByLabelText('Région (facultative)'), REGION_ID);
    await user.click(screen.getByLabelText('Politique'));
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/articles/${ARTICLE_ID}`));
    // Ce qui est parti : les valeurs validées, une clé et le jeton anti-CSRF.
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      method: 'POST',
      csrf: CSRF,
      body: {
        title: 'Crue du fleuve à Kayes',
        excerpt: 'Le fleuve est sorti de son lit.',
        regionId: REGION_ID,
        categoryIds: [CATEGORY_ID],
        heroId: null,
      },
    });
    expect(received[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  // Coupure réseau : le nouvel essai garde la même clé, l'API ne crée donc qu'un article.
  it('garde la même clé d’idempotence après une coupure réseau', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    server.use(
      http.post(`${BFF}/bff/api/admin/articles`, async ({ request }) => {
        attempt += 1;
        await record(request);
        // Premier essai : la connexion tombe.
        if (attempt === 1) return HttpResponse.error();
        return HttpResponse.json(articleOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<ArticleForm categories={categories} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), 'Un titre');
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pas de connexion au serveur');
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(received[1]?.key).toBe(received[0]?.key);
  });

  // Modification : PATCH avec la version lue, message, puis relecture de la page.
  it('enregistre les modifications avec la version lue', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${BFF}/bff/api/admin/articles/${ARTICLE_ID}`, async ({ request }) => {
        await record(request);
        return HttpResponse.json(articleOf({ title: 'Titre corrigé', version: 4 }));
      }),
    );
    renderWithCsrf(<ArticleForm article={articleOf()} categories={categories} regions={regions} />);
    // La signature égale au nom de l'auteur reste vide dans le formulaire.
    expect(screen.getByLabelText('Signature (facultative)')).toHaveValue('');
    const title = screen.getByLabelText('Titre');
    await user.clear(title);
    await user.type(title, 'Titre corrigé');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Modifications enregistrées.');
    expect(received[0]).toMatchObject({
      method: 'PATCH',
      body: { title: 'Titre corrigé', version: 3 },
    });
    expect(router.refresh).toHaveBeenCalled();
  });

  // Conflit : quelqu'un a enregistré avant nous. On propose de recharger.
  it('propose de recharger l’article après un conflit 409', async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${BFF}/bff/api/admin/articles/${ARTICLE_ID}`, () =>
        HttpResponse.json(
          problem(409, 'VERSION_OBSOLETE', 'L’article a été modifié par quelqu’un d’autre.'),
          { status: 409 },
        ),
      ),
    );
    renderWithCsrf(<ArticleForm article={articleOf()} categories={categories} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), ' (suite)');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    // Fenêtre d'alerte avec le message de l'API.
    const dialog = await screen.findByRole('alertdialog', {
      name: 'L’article a changé entre-temps',
    });
    expect(dialog).toHaveTextContent('L’article a été modifié par quelqu’un d’autre.');
    // Recharger relit la page et ferme la fenêtre.
    await user.click(within(dialog).getByRole('button', { name: 'Recharger l’article' }));
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  // Erreur de validation de l'API : le message va sous le bon champ.
  it('place sous le champ les erreurs renvoyées par l’API', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/api/admin/articles`, () =>
        HttpResponse.json(
          problem(400, 'VALIDATION', 'Données invalides', [
            { field: 'title', message: 'Ce titre est déjà pris.' },
          ]),
          { status: 400 },
        ),
      ),
    );
    renderWithCsrf(<ArticleForm categories={categories} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), 'Un titre');
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByText('Ce titre est déjà pris.')).toBeVisible();
    expect(screen.getByLabelText('Titre')).toHaveAttribute('aria-invalid', 'true');
  });

  // Pendant l'envoi, le bouton est désactivé.
  it('désactive le bouton pendant l’enregistrement', async () => {
    const user = userEvent.setup();
    // La réponse attend le signal du test.
    const response = holdResponse();
    server.use(
      http.post(`${BFF}/bff/api/admin/articles`, async () => {
        await response.held;
        return HttpResponse.json(articleOf(), { status: 201 });
      }),
    );
    renderWithCsrf(<ArticleForm categories={categories} regions={regions} />);
    await user.type(screen.getByLabelText('Titre'), 'Un titre');
    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByRole('button', { name: 'Enregistrement…' })).toBeDisabled();
    // La réponse peut maintenant arriver.
    response.release();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });

  // Alerte avant de quitter : un lien interne demande confirmation.
  it('demande confirmation avant de quitter avec des modifications', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onDirtyChange = vi.fn();
    renderWithCsrf(
      <>
        {/* Lien simple : next/link produit le même élément <a>, sans routeur à simuler. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/articles">Tous les articles</a>
        <ArticleForm categories={categories} regions={regions} onDirtyChange={onDirtyChange} />
      </>,
    );
    // Sans modification, aucune question.
    await user.click(screen.getByRole('link', { name: 'Tous les articles' }));
    expect(confirm).not.toHaveBeenCalled();
    // Avec une modification, la question est posée et le parent est prévenu.
    await user.type(screen.getByLabelText('Titre'), 'Un début');
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true));
    await user.click(screen.getByRole('link', { name: 'Tous les articles' }));
    expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
  });
});
