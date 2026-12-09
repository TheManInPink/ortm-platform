// Parcours de bout en bout de la page d'accueil du site public, dans un vrai navigateur.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { lastRequestId, setApiReady } from './support/fake-api';

// Chaque test repart d'une API en bon état.
test.beforeEach(async ({ request }) => {
  await setApiReady(request, true);
});

// Cas normal.
test('la page d’accueil s’affiche et indique que l’API répond', async ({ page }) => {
  // Ouverture de la page.
  await page.goto('/');
  // Titre de l'onglet, celui du layout.
  await expect(page).toHaveTitle('ORTM · Office de Radio et Télévision du Mali');
  // Titre principal.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Office de Radio et Télévision du Mali' }),
  ).toBeVisible();
  // État de l'API.
  await expect(page.getByRole('status')).toHaveText('L’API répond normalement.');
});

// Cas d'erreur.
test('la page reste affichée et prévient quand l’API est en panne', async ({ page, request }) => {
  // On simule une panne de la base.
  await setApiReady(request, false);
  // Ouverture de la page.
  await page.goto('/');
  // La page est bien là, avec un message clair.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('L’API ne répond pas pour le moment.');
});

// proxy.ts → page → API.
test('l’identifiant de requête du proxy arrive jusqu’à l’API', async ({ page, request }) => {
  // Ouverture de la page, en gardant la réponse HTTP.
  const response = await page.goto('/');
  // Identifiant donné au navigateur par proxy.ts.
  const id = response?.headers()['x-request-id'];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  // La fausse API a reçu le même.
  expect(await lastRequestId(request)).toBe(id);
});

// Accessibilité au clavier.
test('le premier appui sur Tab mène au lien « Aller au contenu »', async ({ page }) => {
  // Ouverture de la page.
  await page.goto('/');
  // Premier appui sur Tab.
  await page.keyboard.press('Tab');
  // Le lien d'évitement a le focus.
  await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
});

// En-têtes de sécurité de base.
test('les réponses portent les en-têtes de sécurité', async ({ request }) => {
  // Requête directe sur la page d'accueil.
  const response = await request.get('/');
  // En-têtes attendus (next.config.ts).
  expect(response.headers()['x-frame-options']).toBe('DENY');
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  // Next.js ne se présente pas.
  expect(response.headers()['x-powered-by']).toBeUndefined();
});
