// Socle du site public : en-têtes de sécurité, accessibilité au clavier, identifiant de
// corrélation, page 404 et comportement quand l'API tombe en panne.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { lastRequestId, resetSite, setApiReady } from './support/fake-api';

// Chaque test repart des données de départ, avec un cache du site vidé.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// En-têtes de sécurité de base.
test('les réponses portent les en-têtes de sécurité', async ({ request }) => {
  // Requête directe sur la page d'accueil.
  const response = await request.get('/');
  // En-têtes attendus (next.config.ts).
  expect(response.headers()['x-frame-options']).toBe('DENY');
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  // Aucune lecture audio ou vidéo sans clic, même dans un lecteur intégré.
  expect(response.headers()['permissions-policy']).toContain('autoplay=()');
  // Next.js ne se présente pas.
  expect(response.headers()['x-powered-by']).toBeUndefined();
});

// Accessibilité au clavier.
test('le premier appui sur Tab mène au lien « Aller au contenu »', async ({ page }) => {
  await page.goto('/');
  // Premier appui sur Tab.
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Aller au contenu' });
  await expect(skip).toBeFocused();
  // Entrée : le focus passe à la zone principale.
  await page.keyboard.press('Enter');
  await expect(page.locator('main#contenu')).toBeFocused();
});

// proxy.ts → API.
test('l’identifiant de requête du proxy arrive jusqu’à l’API', async ({ page, request }) => {
  // Une adresse inconnue du nouveau site : le proxy demande à l'API si elle a une redirection.
  const response = await page.goto('/une-ancienne-page-inconnue');
  // Identifiant donné au navigateur par proxy.ts.
  const id = response?.headers()['x-request-id'];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  // La fausse API a reçu le même.
  expect(await lastRequestId(request)).toBe(id);
});

// Page 404.
test('une adresse inconnue répond 404 avec une page utile', async ({ page }) => {
  const response = await page.goto('/articles/cet-article-n-existe-pas');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible();
  await expect(page).toHaveTitle('Page introuvable · ORTM');
  // Liens pour repartir.
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Revenir à l’accueil' }),
  ).toBeVisible();
});

// Panne de l'API pendant une recherche jamais faite (donc absente du cache).
test('une panne de l’API affiche un message clair et un bouton pour réessayer', async ({
  page,
  request,
}) => {
  await setApiReady(request, false);
  await page.goto('/articles?q=panne-de-courant');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Contenu momentanément indisponible' }),
  ).toBeVisible();
  // L'API revient : « Réessayer » affiche la page.
  await setApiReady(request, true);
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Articles' })).toBeVisible();
});
