// Socle du back-office dans un vrai navigateur, avec la fausse API : page de connexion, état
// de l'API, identifiant de requête, protection des pages et protections contre l'indexation.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { errorEvents, lastRequestId, setApiReady } from './support/fake-api';

// Chaque test repart d'une API en bon état.
test.beforeEach(async ({ request }) => {
  await setApiReady(request, true);
});

// Sans session, toute page renvoie vers la connexion.
test('une page protégée renvoie vers la connexion', async ({ page }) => {
  // Visite d'une page de l'espace de travail.
  await page.goto('/articles?statut=BROUILLON');
  // Arrivée sur la connexion, avec la page demandée en paramètre.
  await expect(page).toHaveURL(/\/connexion\?suite=%2Farticles%3Fstatut%3DBROUILLON$/);
  // Titre de l'onglet et titre principal.
  await expect(page).toHaveTitle('Connexion · Back-office ORTM');
  await expect(page.getByRole('heading', { level: 1, name: 'Connexion' })).toBeVisible();
});

// Cas normal.
test('la page de connexion indique que l’API répond', async ({ page }) => {
  // Ouverture de la page.
  await page.goto('/connexion');
  // État de l'API.
  await expect(page.getByRole('status')).toHaveText('L’API répond normalement.');
});

// Cas d'erreur.
test('la page de connexion prévient quand l’API est en panne', async ({ page, request }) => {
  // On simule une panne de la base.
  await setApiReady(request, false);
  // Ouverture de la page.
  await page.goto('/connexion');
  // Message clair.
  await expect(page.getByRole('status')).toHaveText('L’API ne répond pas pour le moment.');
});

// proxy.ts → page → API.
test('l’identifiant de requête du proxy arrive jusqu’à l’API', async ({ page, request }) => {
  // Ouverture de la page, en gardant la réponse HTTP.
  const response = await page.goto('/connexion');
  // Identifiant donné au navigateur par proxy.ts.
  const id = response?.headers()['x-request-id'];
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  // La fausse API a reçu le même.
  expect(await lastRequestId(request)).toBe(id);
});

// Suivi des erreurs : navigateur → /bff/erreurs → GlitchTip.
test('une erreur du navigateur est signalée, sans donnée personnelle', async ({
  page,
  request,
}) => {
  // Page ouverte avec un paramètre qui pourrait être personnel.
  const response = await page.goto('/connexion?suite=%2Fcomptes%3Fq%3Dawa');
  // Erreur que personne n'attrape.
  await page.evaluate(() => {
    setTimeout(() => {
      throw new RangeError('Essai pour awa.traore@ortm.test');
    }, 0);
  });
  // Même identifiant que la page, et rien de personnel.
  const id = response?.headers()['x-request-id'];
  await expect
    .poll(async () => (await errorEvents(request)).find((event) => event.tags['requestId'] === id))
    .toMatchObject({
      tags: { service: 'admin', source: 'navigateur', route: '/connexion' },
      exception: { values: [{ type: 'RangeError', value: 'Essai pour [courriel]' }] },
    });
  expect(JSON.stringify(await errorEvents(request))).not.toContain('awa');
});

// Les trois protections contre l'indexation.
test.describe('le back-office n’est jamais indexé', () => {
  // Balise meta.
  test('la page porte la balise robots « noindex, nofollow »', async ({ page }) => {
    // Ouverture de la page.
    await page.goto('/connexion');
    // Contenu de la balise.
    const robots = page.locator('meta[name="robots"]');
    await expect(robots).toHaveAttribute('content', /noindex/);
    await expect(robots).toHaveAttribute('content', /nofollow/);
  });

  // En-tête HTTP, y compris sur les fichiers qui ne sont pas des pages.
  test('chaque réponse porte l’en-tête X-Robots-Tag', async ({ request }) => {
    // Une page, l'icône et robots.txt.
    for (const path of ['/connexion', '/icon.svg', '/robots.txt']) {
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
