// Parcours complet de rédaction sur la vraie API et PostgreSQL :
// la journaliste écrit et soumet un article, l'éditeur l'approuve, l'administratrice le publie.
// En chemin : écrans obligatoires du compte (mot de passe provisoire, double authentification),
// illustration, conflit 409 entre deux onglets, alerte avant de quitter, codes de secours.
// Puis les protections de la session : cookies HttpOnly, jeton anti-CSRF, renouvellement.

// Outils de test de Playwright.
import { expect, test, type Page } from '@playwright/test';
// Codes de double authentification, calculés comme le ferait une application sur téléphone.
import { generate } from 'otplib';
// Outils du parcours.
import {
  ACCOUNTS,
  e2ePassword,
  LEAVE_MESSAGE,
  login,
  logout,
  PNG,
  resetData,
} from './support/parcours';

// Nouveau mot de passe choisi par la journaliste.
const NEW_PASSWORD = 'Le fleuve Niger coule vers Gao 2026';
// Titres de l'article.
const TITLE = 'Crue du fleuve Sénégal à Kayes';
const TITLE_OTHER_TAB = 'Crue du fleuve Sénégal : les quartiers bas évacués';
// Description de l'illustration.
const HERO_ALT = 'Le fleuve Sénégal en crue près de Kayes';

// Ouvre l'article du parcours depuis la liste, avec un filtre de statut.
async function openArticle(page: Page, shortcut: string, title: string) {
  // Raccourci du tableau de bord, puis lien de la liste.
  await page.goto('/');
  await page.getByRole('link', { name: shortcut }).click();
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

// Le circuit éditorial : les étapes dépendent les unes des autres.
test.describe.serial('circuit journaliste → éditeur → administratrice', () => {
  // Données propres avant le circuit (et avant un éventuel nouvel essai en CI).
  test.beforeAll(() => resetData());

  // Adresse de l'article créé, partagée par les étapes suivantes.
  let articleUrl = '';
  // Code de secours gardé par l'administratrice.
  let recoveryCode = '';

  test('la journaliste change son mot de passe provisoire, rédige et soumet', async ({
    page,
    context,
  }) => {
    // Sans session, la page demandée mène à la connexion, puis revient après.
    await page.goto('/articles/nouveau');
    await expect(page).toHaveURL(/\/connexion\?suite=%2Farticles%2Fnouveau$/);
    await page
      .getByLabel('Adresse électronique ou nom d’utilisateur')
      .fill(ACCOUNTS.journaliste.username);
    await page.getByLabel('Mot de passe', { exact: true }).fill(e2ePassword());
    await page.getByRole('button', { name: 'Se connecter' }).click();

    // Écran obligatoire : le mot de passe est provisoire.
    await expect(page).toHaveURL(/\/compte\/mot-de-passe\?suite=%2Farticles%2Fnouveau$/);
    await expect(page.getByText('Votre mot de passe est provisoire.')).toBeVisible();
    await page.getByLabel('Mot de passe actuel').fill(e2ePassword());
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel('Nouveau mot de passe, encore').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Changer le mot de passe' }).click();

    // Retour à la page demandée au départ.
    await expect(page).toHaveURL(/\/articles\/nouveau$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Nouvel article' })).toBeVisible();

    // Validation du formulaire avant l'envoi.
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await expect(page.getByText('Champ obligatoire')).toBeVisible();

    // Rédaction.
    await page.getByLabel('Titre', { exact: true }).fill(TITLE);
    await page.getByLabel('Chapeau', { exact: true }).fill('Le fleuve est sorti de son lit.');
    await page
      .getByLabel('Texte', { exact: true })
      .fill('<p>Les eaux ont envahi plusieurs quartiers.</p><script>alert(1)</script>');
    await page.getByLabel('Région (facultative)').selectOption({ label: 'Kayes' });
    await page.getByLabel('Société').check();

    // Illustration : téléversée à travers le BFF jusqu'à l'API.
    await page
      .getByLabel('Nouvelle image')
      .setInputFiles({ name: 'crue.png', mimeType: 'image/png', buffer: PNG });
    await page.getByLabel('Description de l’image').fill(HERO_ALT);
    await page.getByRole('button', { name: 'Téléverser l’image' }).click();
    await expect(page.getByText('Image téléversée.')).toBeVisible();

    // Création du brouillon, puis sa page.
    await page.getByRole('button', { name: 'Créer le brouillon' }).click();
    await expect(page).toHaveURL(/\/articles\/[0-9a-f-]{36}$/);
    articleUrl = new URL(page.url()).pathname;
    await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(page.getByText('Brouillon', { exact: true })).toBeVisible();
    // L'image est servie par l'API et s'affiche vraiment.
    const hero = page.getByRole('img', { name: HERO_ALT });
    await expect.poll(() => hero.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1);
    // Le script a été retiré par l'API à l'enregistrement.
    await expect(page.getByLabel('Texte', { exact: true })).not.toHaveValue(/<script>/);

    // Alerte avant de quitter : une modification, puis un lien interne.
    await page.getByLabel('Titre', { exact: true }).fill(`${TITLE} (brouillon)`);
    // La fenêtre « confirm » bloque la page : on la traite dès qu'elle s'ouvre, en refusant.
    let question = '';
    page.once('dialog', (dialog) => {
      question = dialog.message();
      void dialog.dismiss();
    });
    await page.getByRole('link', { name: '← Tous les articles' }).click();
    expect(question).toBe(LEAVE_MESSAGE);
    // On reste sur la page.
    await expect(page).toHaveURL(new RegExp(`${articleUrl}$`));

    // Conflit : un deuxième onglet enregistre une autre version entre-temps.
    const otherTab = await context.newPage();
    await otherTab.goto(articleUrl);
    await otherTab.getByLabel('Titre', { exact: true }).fill(TITLE_OTHER_TAB);
    await otherTab.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    await expect(otherTab.getByText('Modifications enregistrées.')).toBeVisible();
    await otherTab.close();
    // Le premier onglet enregistre sa version, devenue obsolète : 409 et proposition de
    // recharger l'article.
    await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
    const conflict = page.getByRole('alertdialog', { name: 'L’article a changé entre-temps' });
    await expect(conflict).toBeVisible();
    await conflict.getByRole('button', { name: 'Recharger l’article' }).click();
    await expect(page.getByLabel('Titre', { exact: true })).toHaveValue(TITLE_OTHER_TAB);

    // Soumission à la relecture.
    await page.getByRole('button', { name: 'Soumettre à la relecture' }).click();
    await expect(page.getByText('L’article est envoyé en relecture.')).toBeVisible();
    await expect(page.getByText('En relecture', { exact: true })).toBeVisible();
    // L'autrice ne peut plus modifier le texte pendant la relecture.
    await expect(page.getByLabel('Titre', { exact: true })).toBeHidden();
    await logout(page);
  });

  test('l’éditeur approuve sans pouvoir publier', async ({ page }) => {
    // Connexion et liste des articles à relire.
    await login(page, ACCOUNTS.editeur.username, e2ePassword());
    await expect(
      page.getByRole('heading', { level: 1, name: `Bonjour ${ACCOUNTS.editeur.name}` }),
    ).toBeVisible();
    await openArticle(page, 'Articles à relire', TITLE_OTHER_TAB);
    // Boutons selon /auth/me et availableActions : pas de publication pour un éditeur.
    await expect(page.getByRole('button', { name: 'Demander une correction' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publier maintenant' })).toHaveCount(0);
    // Approbation.
    await page.getByRole('button', { name: 'Approuver' }).click();
    await expect(page.getByText('L’article est approuvé.')).toBeVisible();
    await expect(page.getByText('Approuvé', { exact: true })).toBeVisible();
    await logout(page);
  });

  test('l’administratrice active la double authentification puis publie', async ({ page }) => {
    // Connexion : le rôle exige la double authentification, écran obligatoire.
    await login(page, ACCOUNTS.admin.username, e2ePassword());
    await expect(page).toHaveURL(/\/compte\/double-authentification\?obligatoire=1&suite=%2F$/);
    await expect(page.getByText('Votre rôle exige la double authentification.')).toBeVisible();
    await page.getByRole('button', { name: 'Configurer la double authentification' }).click();
    // QR code affiché, et clé lue comme le ferait l'application du téléphone.
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    const secret = (await page.getByTestId('cle-mfa').innerText()).replace(/\s/g, '');
    await page.getByLabel('Code affiché par l’application').fill(await generate({ secret }));
    await page.getByRole('button', { name: 'Activer' }).click();

    // Codes de secours : « Continuer » attend la case cochée.
    const section = page.getByRole('region', { name: 'Vos codes de secours' });
    await expect(section).toBeVisible();
    const codes = section.getByRole('listitem');
    await expect(codes).toHaveCount(10);
    recoveryCode = (await codes.first().innerText()).trim();
    const next = page.getByRole('button', { name: 'Continuer' });
    await expect(next).toBeDisabled();
    await page.getByLabel('J’ai rangé ces codes en lieu sûr.').check();
    await next.click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Bonjour ${ACCOUNTS.admin.name}` }),
    ).toBeVisible();

    // Publication, avec confirmation.
    await openArticle(page, 'Articles à publier', TITLE_OTHER_TAB);
    await page.getByRole('button', { name: 'Publier maintenant' }).click();
    const confirm = page.getByRole('dialog', { name: 'Publier cet article ?' });
    await confirm.getByRole('button', { name: 'Publier', exact: true }).click();
    await expect(page.getByText('L’article est publié sur le site.')).toBeVisible();
    await expect(page.getByText('Publié', { exact: true })).toBeVisible();
    await logout(page);
  });

  test('l’administratrice se reconnecte avec un code de secours', async ({ page }) => {
    // Mot de passe, puis code de secours à la place du code du téléphone.
    await login(page, ACCOUNTS.admin.username, e2ePassword(), recoveryCode);
    await expect(
      page.getByRole('heading', { level: 1, name: `Bonjour ${ACCOUNTS.admin.name}` }),
    ).toBeVisible();
    // Un code de secours ne sert qu'une fois.
    await logout(page);
    await page.goto('/connexion');
    await page
      .getByLabel('Adresse électronique ou nom d’utilisateur')
      .fill(ACCOUNTS.admin.username);
    await page.getByLabel('Mot de passe', { exact: true }).fill(e2ePassword());
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await page.getByLabel('Code de vérification').fill(recoveryCode);
    await page.getByRole('button', { name: 'Valider le code' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/connexion/);
  });
});

// Protections de la session, avec le compte de l'éditeur.
test.describe('session protégée par le BFF', () => {
  // Connexion avant chaque test.
  test.beforeEach(async ({ page }) => {
    await login(page, ACCOUNTS.editeur.username, e2ePassword());
  });

  test('les jetons restent dans des cookies invisibles pour JavaScript', async ({
    page,
    context,
  }) => {
    // Les trois cookies : HttpOnly, Secure, SameSite=Lax.
    const cookies = await context.cookies();
    for (const name of ['__Host-ortm-acces', '__Host-ortm-session', '__Host-ortm-csrf']) {
      const cookie = cookies.find((item) => item.name === name);
      expect(cookie, name).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
        path: '/',
      });
    }
    // JavaScript n'en voit aucun.
    expect(await page.evaluate(() => document.cookie)).toBe('');
    // Le jeton d'accès n'apparaît pas dans la page.
    const access = cookies.find((item) => item.name === '__Host-ortm-acces');
    expect(await page.content()).not.toContain(access?.value);
  });

  test('une modification sans jeton anti-CSRF est refusée', async ({ page }) => {
    // Requête envoyée depuis la page elle-même, sans l'en-tête x-csrf-token.
    const result = await page.evaluate(async () => {
      const response = await fetch('/bff/api/admin/articles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Article forgé' }),
      });
      return { status: response.status, body: (await response.json()) as { code: string } };
    });
    expect(result).toEqual({ status: 403, body: expect.objectContaining({ code: 'JETON_CSRF' }) });
  });

  test('une modification venue d’un autre site est refusée', async ({ page }) => {
    // Même session, mais une origine étrangère.
    const response = await page.request.post('/bff/api/admin/articles', {
      headers: { origin: 'https://site-pirate.example', 'content-type': 'application/json' },
      data: { title: 'Article forgé' },
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'ORIGINE_REFUSEE' });
  });

  test('le jeton d’accès expiré est renouvelé sans revenir à la connexion', async ({
    page,
    context,
  }) => {
    // Jetons avant.
    const before = await context.cookies();
    const refreshBefore = before.find((item) => item.name === '__Host-ortm-session')?.value;
    // Le jeton d'accès disparaît, comme à son expiration.
    await context.clearCookies({ name: '__Host-ortm-acces' });
    // La page suivante s'affiche quand même.
    await page.goto('/articles');
    await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeVisible();
    // Nouveau jeton d'accès, et jeton de renouvellement remplacé (usage unique).
    const after = await context.cookies();
    expect(after.find((item) => item.name === '__Host-ortm-acces')?.value).toBeTruthy();
    expect(after.find((item) => item.name === '__Host-ortm-session')?.value).not.toBe(
      refreshBefore,
    );
  });

  test('la déconnexion efface la session', async ({ page, context }) => {
    // Bouton de la barre.
    await logout(page);
    // Plus aucun jeton.
    const names = (await context.cookies()).map((item) => item.name);
    expect(names).not.toContain('__Host-ortm-acces');
    expect(names).not.toContain('__Host-ortm-session');
    // Les pages protégées renvoient à la connexion.
    await page.goto('/articles');
    await expect(page).toHaveURL(/\/connexion\?suite=%2Farticles$/);
  });
});
