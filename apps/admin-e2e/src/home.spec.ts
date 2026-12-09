// Parcours de bout en bout de la page d'accueil du back-office, dans un vrai navigateur.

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
  await expect(page).toHaveTitle('Back-office ORTM');
  // Titre principal.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Back-office de l’ORTM' }),
  ).toBeVisible();
  // État de l'API.
  await expect(page.getByRole('status')).toHaveText('L’API répond normalement.');
});

// Cas d'erreur.
test('la page prévient quand l’API est en panne', async ({ page, request }) => {
  // On simule une panne de la base.
  await setApiReady(request, false);
  // Ouverture de la page.
  await page.goto('/');
  // Message clair.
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

// Les trois protections contre l'indexation.
test.describe('le back-office n’est jamais indexé', () => {
  // Balise meta.
  test('la page porte la balise robots « noindex, nofollow »', async ({ page }) => {
    // Ouverture de la page.
    await page.goto('/');
    // Contenu de la balise.
    const robots = page.locator('meta[name="robots"]');
    await expect(robots).toHaveAttribute('content', /noindex/);
    await expect(robots).toHaveAttribute('content', /nofollow/);
  });

  // En-tête HTTP, y compris sur les fichiers qui ne sont pas des pages.
  test('chaque réponse porte l’en-tête X-Robots-Tag', async ({ request }) => {
    // Une page, l'icône et robots.txt.
    for (const path of ['/', '/icon.svg', '/robots.txt']) {
      // Requête directe.
      const response = await request.get(path);
      // En-tête présent partout.
      expect(response.headers()['x-robots-tag'], path).toBe('noindex, nofollow, noarchive');
    }
  });

  // robots.txt.
  test('robots.txt interdit tout le site', async ({ request }) => {
    // Lecture du fichier.
    const body = await (await request.get('/robots.txt')).text();
    // Tous les robots, tout le site.
    expect(body).toContain('User-Agent: *');
    expect(body).toContain('Disallow: /');
  });
});
