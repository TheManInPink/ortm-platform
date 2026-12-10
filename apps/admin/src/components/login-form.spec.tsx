// Tests du formulaire de connexion : rendu, validation, code de double authentification,
// erreurs de l'API et bouton désactivé pendant l'envoi.

// Lecture de la page et simulation des actions de l'utilisateur.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
// Fausses réponses réseau.
import { http, HttpResponse } from 'msw';
// Rendu en HTML, comme le fait le serveur Next.js.
import { renderToString } from 'react-dom/server';
// Fournisseur du jeton anti-CSRF.
import { CsrfProvider } from '../lib/client/csrf';
// Outils communs des tests.
import { CSRF, problem, renderWithCsrf } from '../../test/fixtures';
import { BFF, holdResponse, server } from '../../test/msw';
// Navigation remplacée par une fonction espionne.
import { navigateTo } from '../lib/client/navigate';
// Élément testé.
import { LoginForm } from './login-form';

// Le faux navigateur ne sait pas changer de page : on remplace la fonction.
vi.mock('../lib/client/navigate', () => ({ navigateTo: vi.fn() }));

// Requêtes reçues par le faux BFF, pour vérifier ce qui est parti.
let received: { body: unknown; csrf: string | null }[] = [];

// Remplit identifiant et mot de passe.
async function fillCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(
    screen.getByLabelText('Adresse électronique ou nom d’utilisateur'),
    'Journaliste',
  );
  await user.type(screen.getByLabelText('Mot de passe'), 'mot-de-passe-correct');
}

describe('LoginForm', () => {
  // Chaque test repart de zéro.
  beforeEach(() => {
    received = [];
    vi.mocked(navigateTo).mockReset();
  });

  // Rendu.
  it('affiche les deux champs, sans le champ du code', () => {
    renderWithCsrf(<LoginForm next="/" />);
    expect(screen.getByLabelText('Adresse électronique ou nom d’utilisateur')).toBeVisible();
    expect(screen.getByLabelText('Mot de passe')).toBeVisible();
    expect(screen.queryByLabelText('Code de vérification')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeEnabled();
  });

  // Avant que React prenne la main, un clic enverrait le formulaire sans passer par nous :
  // le HTML produit par le serveur doit donc avoir un bouton désactivé et la méthode POST.
  it('garde le bouton désactivé dans le HTML du serveur', () => {
    const html = renderToString(
      <CsrfProvider token={CSRF}>
        <LoginForm next="/" />
      </CsrfProvider>,
    );
    // Le formulaire ne mettrait jamais le mot de passe dans l'adresse.
    expect(html).toContain('method="post"');
    // Le bouton porte l'attribut disabled.
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });

  // Validation : rien ne part vers le serveur.
  it('signale les champs vides sans appeler le serveur', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/auth/login`, () => {
        received.push({ body: null, csrf: null });
        return HttpResponse.json({ connecte: true });
      }),
    );
    renderWithCsrf(<LoginForm next="/" />);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    // Deux messages « Champ obligatoire », et les champs marqués invalides.
    expect(await screen.findAllByText('Champ obligatoire')).toHaveLength(2);
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('aria-invalid', 'true');
    expect(received).toHaveLength(0);
  });

  // Cas normal : connexion, jeton anti-CSRF envoyé, puis changement de page.
  it('envoie les identifiants avec le jeton anti-CSRF puis ouvre la page demandée', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/auth/login`, async ({ request }) => {
        received.push({ body: await request.json(), csrf: request.headers.get('x-csrf-token') });
        return HttpResponse.json({ connecte: true });
      }),
    );
    renderWithCsrf(<LoginForm next="/articles" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    // Identifiant normalisé par le schéma, et jeton dans l'en-tête.
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/articles'));
    expect(received).toEqual([
      {
        body: { identifier: 'journaliste', password: 'mot-de-passe-correct' },
        csrf: CSRF,
      },
    ]);
  });

  // Double authentification : le champ du code apparaît, puis le code part avec le reste.
  it('demande le code de vérification quand l’API l’exige', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/auth/login`, async ({ request }) => {
        const body = (await request.json()) as { otp?: string };
        received.push({ body, csrf: request.headers.get('x-csrf-token') });
        // Premier envoi sans code : l'API le demande.
        if (!body.otp)
          return HttpResponse.json(problem(401, 'MFA_REQUISE', 'Code de vérification requis'), {
            status: 401,
          });
        return HttpResponse.json({ connecte: true });
      }),
    );
    renderWithCsrf(<LoginForm next="/" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    // Le champ apparaît et reçoit le focus ; les autres ne sont plus modifiables.
    const otp = await screen.findByLabelText('Code de vérification');
    await waitFor(() => expect(otp).toHaveFocus());
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('readonly');
    // Valider sans code : message, aucun envoi de plus.
    await user.click(screen.getByRole('button', { name: 'Valider le code' }));
    expect(
      await screen.findByText('Saisissez le code à 6 chiffres de votre application.'),
    ).toBeVisible();
    expect(received).toHaveLength(1);
    // Avec le code.
    await user.type(otp, '123456');
    await user.click(screen.getByRole('button', { name: 'Valider le code' }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/'));
    expect(received[1]?.body).toMatchObject({ otp: '123456' });
  });

  // Erreur : identifiants refusés.
  it('affiche le message de l’API quand les identifiants sont faux', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/auth/login`, () =>
        HttpResponse.json(problem(401, 'IDENTIFIANTS', 'Identifiants invalides'), {
          status: 401,
        }),
      ),
    );
    renderWithCsrf(<LoginForm next="/" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Identifiants invalides');
    expect(navigateTo).not.toHaveBeenCalled();
  });

  // Erreur : trop d'essais.
  it('explique qu’il faut patienter après trop d’essais', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BFF}/bff/auth/login`, () =>
        HttpResponse.json(problem(429, 'TROP_DE_REQUETES', 'Too many'), { status: 429 }),
      ),
    );
    renderWithCsrf(<LoginForm next="/" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Trop de tentatives');
  });

  // Erreur : réseau coupé.
  it('prévient quand le serveur est injoignable', async () => {
    const user = userEvent.setup();
    server.use(http.post(`${BFF}/bff/auth/login`, () => HttpResponse.error()));
    renderWithCsrf(<LoginForm next="/" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pas de connexion au serveur');
  });

  // Pendant l'envoi, le bouton est désactivé : pas de double envoi.
  it('désactive le bouton pendant l’envoi', async () => {
    const user = userEvent.setup();
    // La réponse attend le signal du test.
    const response = holdResponse();
    server.use(
      http.post(`${BFF}/bff/auth/login`, async () => {
        await response.held;
        return HttpResponse.json(problem(401, 'IDENTIFIANTS', 'Identifiants invalides'), {
          status: 401,
        });
      }),
    );
    renderWithCsrf(<LoginForm next="/" />);
    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    // Pendant la requête.
    expect(await screen.findByRole('button', { name: 'Connexion…' })).toBeDisabled();
    // La réponse peut maintenant arriver.
    response.release();
    // Après la réponse.
    expect(await screen.findByRole('button', { name: 'Se connecter' })).toBeEnabled();
  });
});
