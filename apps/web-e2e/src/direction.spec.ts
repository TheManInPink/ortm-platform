// Pages de la Direction générale (appels d'offres, tarifs, anciens directeurs généraux) et page
// d'un communiqué du Conseil des ministres. Les données viennent de la fausse API : treize
// appels d'offres dont un clos, deux tarifs dont un tableur, deux biographies dont une sans
// fichier.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { resetSite } from './support/fake-api';

// Chaque test repart des données de départ, avec un cache du site vidé.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// Page d'accueil de la Direction.
test('la Direction montre trois rubriques en cartes, chacune avec son lien', async ({ page }) => {
  await page.goto('/');
  // Le lien est dans la navigation principale.
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Direction' })
    .click();
  await expect(page).toHaveURL('/direction');
  await expect(page.getByRole('heading', { level: 1, name: 'Direction générale' })).toBeVisible();
  // Trois rubriques, chacune avec le nombre total de documents.
  const tenders = page.getByRole('region', { name: 'Appels d’offres' });
  await expect(
    tenders.getByRole('link', { name: 'Tout voir : Appels d’offres (13)' }),
  ).toBeVisible();
  await expect(tenders.getByRole('article')).toHaveCount(3);
  await expect(
    page.getByRole('region', { name: 'Tarifs' }).getByRole('link', { name: /Tout voir/ }),
  ).toHaveText(/\(2\)/);
  await expect(page.getByRole('region', { name: 'Anciens directeurs généraux' })).toBeVisible();
});

// Carte d'un appel d'offres : type, état, dates, poids du fichier, téléchargement.
test('une carte d’appel d’offres donne l’état, la date limite et le fichier', async ({ page }) => {
  await page.goto('/direction/appels-d-offres');
  // Appel d'offres ouvert (date limite en 2099).
  const open = page
    .getByRole('main')
    .getByRole('article')
    .filter({ hasText: 'Acquisition de caméras pour ORTM 2' });
  await expect(open.getByText('Appel d’offres', { exact: true })).toBeVisible();
  await expect(open.getByText('Ouvert', { exact: true })).toBeVisible();
  await expect(open.getByText('15 janvier 2099 à 17:00')).toBeVisible();
  const download = open.getByRole('link', {
    name: 'Télécharger « Acquisition de caméras pour ORTM 2 » (PDF, 512 Ko)',
  });
  await expect(download).toHaveAttribute('href', /\/api\/v1\/documents\/d1\/download$/);
  // Le lien mène bien à un fichier.
  const response = await page.request.get((await download.getAttribute('href')) ?? '');
  expect(response.headers()['content-type']).toBe('application/pdf');
});

// Pagination : treize appels d'offres, douze par page. Les cartes sont comptées dans la zone
// principale : le bloc des communiqués de la mise en page est lui aussi un article.
test('les appels d’offres se lisent sur deux pages, le clos compris', async ({ page }) => {
  await page.goto('/direction/appels-d-offres');
  await expect(page.getByRole('heading', { level: 2, name: '13 documents' })).toBeVisible();
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards).toHaveCount(12);
  // Les plus récents d'abord : l'appel d'offres clos d'octobre est sur la première page, avec
  // sa région.
  const closed = cards.filter({ hasText: 'Rénovation du studio de Radio Rurale de Kayes' });
  await expect(closed.getByText('Clos', { exact: true })).toBeVisible();
  await expect(closed.getByText('Kayes', { exact: true })).toBeVisible();
  // La deuxième page garde le plus ancien.
  await page
    .getByRole('navigation', { name: 'Pagination' })
    .getByRole('link', { name: 'Suivante' })
    .click();
  await expect(page).toHaveURL('/direction/appels-d-offres?page=2');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Appel d’offres numéro 3');
});

// Tarifs : un tableur est annoncé comme tel.
test('une grille de tarifs en tableur annonce son type et son poids', async ({ page }) => {
  await page.goto('/direction/tarifs');
  await expect(
    page.getByRole('link', { name: 'Télécharger « Tarifs publicitaires 2027 » (tableur, 1,5 Mo)' }),
  ).toBeVisible();
  // Pas d'état Ouvert ou Clos hors appel d'offres.
  await expect(page.getByText('Ouvert', { exact: true })).toHaveCount(0);
});

// Biographie rédigée sans fichier : texte lisible, aucun lien de téléchargement.
test('une biographie sans fichier se lit directement', async ({ page }) => {
  await page.goto('/direction/anciens-directeurs-generaux');
  const biography = page
    .getByRole('article')
    .filter({ hasText: 'Directeur général de 1992 à 1999' });
  await expect(biography.getByText('Il a lancé la deuxième chaîne de télévision.')).toBeVisible();
  await expect(biography.getByRole('link')).toHaveCount(0);
});

// Adresses fausses : page introuvable, ou adresse corrigée.
test('une rubrique inconnue répond 404 et une page fausse est corrigée', async ({ page }) => {
  const missing = await page.goto('/direction/resultats-du-bac');
  expect(missing?.status()).toBe(404);
  await page.goto('/direction/tarifs?page=1');
  await expect(page).toHaveURL('/direction/tarifs');
});

// Page d'un communiqué : titre, séance, fichier et texte.
test('un communiqué a sa propre page avec son texte et sa pièce jointe', async ({ page }) => {
  await page.goto('/communiques');
  // Le lien de la liste (le bloc de la mise en page a le même, hors de la zone principale).
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Communiqué du Conseil des ministres du 03/12/2026', exact: true })
    .click();
  await expect(page).toHaveURL('/communiques/communique-2026-12-03');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Communiqué du Conseil des ministres du 03/12/2026',
    }),
  ).toBeVisible();
  await expect(page.getByRole('main').getByText('Séance du 3 décembre 2026')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Télécharger le communiqué (PDF, 240 Ko)' }),
  ).toHaveAttribute('href', /\/api\/v1\/communiques\/communique-2026-12-03\/download$/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Au titre du ministère de la Communication' }),
  ).toBeVisible();
  // Un communiqué inconnu répond 404.
  const missing = await page.goto('/communiques/communique-1900-01-01');
  expect(missing?.status()).toBe(404);
});
