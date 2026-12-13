// Articles, rubriques, régions et communiqués : filtres et pagination dans l'adresse, bouton de
// réinitialisation, page d'un article.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { fakeApiState, resetSite } from './support/fake-api';

// Chaque test repart des données de départ, avec un cache du site vidé.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// Pagination.
test('la liste des articles se pagine par l’adresse', async ({ page }) => {
  await page.goto('/articles');
  const results = page.getByRole('region', { name: /15 articles/ });
  await expect(results.getByRole('heading', { level: 2 })).toContainText('page 1 sur 2');
  // Page suivante : le numéro est dans l'adresse.
  await page
    .getByRole('navigation', { name: 'Pagination' })
    .getByRole('link', { name: 'Suivante' })
    .click();
  await expect(page).toHaveURL('/articles?page=2');
  await expect(page.getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  // Il reste trois articles sur la deuxième page.
  await expect(results.getByRole('article')).toHaveCount(3);
});

// Filtres et réinitialisation.
test('les filtres passent dans l’adresse et se réinitialisent', async ({ page }) => {
  await page.goto('/articles');
  // Pas de bouton de réinitialisation sans filtre.
  await expect(page.getByRole('link', { name: 'Réinitialiser les filtres' })).toHaveCount(0);
  // Rubrique Économie.
  // Libellé exact : la navigation du pied de page s'appelle « Rubriques du site ».
  await page.getByLabel('Rubrique', { exact: true }).selectOption({ label: 'Économie' });
  await page.getByRole('button', { name: 'Filtrer' }).click();
  // Adresse propre : les champs vides du formulaire ont disparu.
  await expect(page).toHaveURL('/articles?categorie=economie');
  await expect(page.getByRole('heading', { level: 2, name: '4 articles' })).toBeVisible();
  // Le filtre reste choisi après le rechargement.
  await page.reload();
  await expect(page.getByLabel('Rubrique', { exact: true })).toHaveValue('economie');
  // Réinitialisation.
  await page.getByRole('link', { name: 'Réinitialiser les filtres' }).click();
  await expect(page).toHaveURL('/articles');
  await expect(page.getByLabel('Rubrique', { exact: true })).toHaveValue('');
});

// Recherche.
test('la recherche trouve un article et se partage par l’adresse', async ({ page }) => {
  await page.goto('/articles');
  await page.getByLabel('Rechercher').fill('budget');
  await page.getByRole('button', { name: 'Filtrer' }).click();
  await expect(page).toHaveURL('/articles?q=budget');
  await expect(page).toHaveTitle('Recherche « budget » · ORTM');
  // Une recherche n'est pas faite pour les moteurs.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
  // Le même titre est aussi dans le bandeau « À LA UNE » : on clique dans les résultats.
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Le budget 2027 adopté en Conseil des ministres' })
    .click();
  await expect(page).toHaveURL('/articles/budget-2027-adopte');
});

// Limite de débit : l'API compte une liste pour le serveur du site, une recherche pour le visiteur.
test('une liste est lue au nom du serveur, une recherche au nom du visiteur', async ({
  page,
  request,
}) => {
  // Liste filtrée : le serveur la lit pour son cache.
  await page.goto('/articles?categorie=economie');
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeVisible();
  // Recherche : envoyée pour le visiteur.
  await page.goto('/articles?q=budget');
  await expect(
    page
      .getByRole('main')
      .getByRole('link', { name: 'Le budget 2027 adopté en Conseil des ministres' }),
  ).toBeVisible();
  // Ce que la fausse API a reçu pour la liste des articles.
  const calls = (await fakeApiState(request)).graphqlCalls.filter(
    (call) => call.operationName === 'Articles',
  );
  // La liste : le secret seul, sans adresse (sinon le cache serait découpé par visiteur).
  expect(calls).toContainEqual({
    operationName: 'Articles',
    q: null,
    serverKey: true,
    visitorIp: false,
  });
  // La recherche : le secret et l'adresse du visiteur.
  expect(calls).toContainEqual({
    operationName: 'Articles',
    q: 'budget',
    serverKey: true,
    visitorIp: true,
  });
  // Aucune lecture sans mot cherché ne porte l'adresse d'un visiteur.
  expect(calls.filter((call) => !call.q).every((call) => !call.visitorIp)).toBe(true);
});

// Page d'un article.
test('la page d’un article montre le texte, la signature et les articles liés', async ({
  page,
}) => {
  await page.goto('/articles/budget-2027-adopte');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Le budget 2027 adopté en Conseil des ministres' }),
  ).toBeVisible();
  await expect(page).toHaveTitle('Le budget 2027 adopté en Conseil des ministres · ORTM');
  // Fil d'Ariane.
  const breadcrumb = page.getByRole('navigation', { name: 'Fil d’Ariane' });
  await expect(breadcrumb.getByRole('link', { name: 'Articles' })).toHaveAttribute(
    'href',
    '/articles',
  );
  // Signature, date et région.
  await expect(page.getByText('Par Awa Traoré')).toBeVisible();
  await expect(page.locator('time[datetime="2026-12-09T08:00:00.000Z"]').first()).toHaveText(
    '09 12, 2026',
  );
  // Texte HTML de l'article.
  await expect(page.getByRole('heading', { level: 2, name: 'Les grandes lignes' })).toBeVisible();
  // Articles liés (même rubrique).
  await expect(page.getByRole('region', { name: 'À lire aussi' }).getByRole('article')).toHaveCount(
    3,
  );
});

// Rubriques.
test('les rubriques mènent à leurs articles puis à la liste filtrée', async ({ page }) => {
  await page.goto('/categories');
  await page.getByRole('main').getByRole('link', { name: 'Économie' }).click();
  await expect(page).toHaveURL('/categories/economie');
  await expect(page.getByRole('heading', { level: 1, name: 'Économie' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(4);
  // Une rubrique inconnue n'existe pas.
  const response = await page.goto('/categories/rubrique-inconnue');
  expect(response?.status()).toBe(404);
});

// Régions.
test('les régions montrent leur chef-lieu et leurs articles', async ({ page }) => {
  await page.goto('/regions');
  await expect(page.getByText('Chef-lieu : Sikasso')).toBeVisible();
  await page.getByRole('link', { name: /District de Bamako/ }).click();
  await expect(page).toHaveURL('/regions/district-de-bamako');
  await expect(page.getByRole('heading', { level: 1, name: 'District de Bamako' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(6);
});

// Communiqués.
test('les communiqués se filtrent par jour, mois et année, puis se réinitialisent', async ({
  page,
}) => {
  await page.goto('/communiques');
  // Zone des résultats (son titre passe au singulier quand il n'en reste qu'un).
  const results = page.getByRole('region', { name: /communiqu/ });
  await expect(results.getByRole('heading', { level: 2 })).toHaveText('12 communiqués');
  // Dix par page : la deuxième page en a deux.
  await page
    .getByRole('navigation', { name: 'Pagination' })
    .getByRole('link', { name: 'Page 2' })
    .click();
  await expect(page).toHaveURL('/communiques?page=2');
  await expect(results.getByRole('article')).toHaveCount(2);
  // Filtre complet sur la page elle-même (le premier formulaire de la page).
  const filters = page.getByRole('search');
  await filters.getByLabel('Jour').selectOption('3');
  await filters.getByLabel('Mois').selectOption({ label: 'décembre' });
  await filters.getByLabel('Année').selectOption('2026');
  await filters.getByRole('button', { name: 'Rechercher' }).click();
  await expect(page).toHaveURL('/communiques?jour=3&mois=12&annee=2026');
  await expect(results.getByRole('heading', { level: 2 })).toHaveText(
    '1 communiqué · 3 décembre 2026',
  );
  // Réinitialisation.
  await page.getByRole('link', { name: 'Réinitialiser les filtres' }).click();
  await expect(page).toHaveURL('/communiques');
});
