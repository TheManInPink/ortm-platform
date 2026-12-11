// Référencement et rafraîchissement : métadonnées, JSON-LD, plan du site, robots.txt,
// redirections de l'ancien site et route /api/revalidate appelée par l'API.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API et du site.
import { renameArticle, resetSite, revalidate } from './support/fake-api';

// Chaque test repart des données de départ, avec un cache du site vidé.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// Métadonnées d'un article.
test('un article a son adresse canonique, sa carte Open Graph et son JSON-LD', async ({ page }) => {
  await page.goto('/articles/budget-2027-adopte');
  const url = 'http://127.0.0.1:3100/articles/budget-2027-adopte';
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', url);
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', url);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /\/media\/article-1\.svg$/,
  );
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'fr_FR');
  // Données structurées NewsArticle.
  const jsonLd = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ?? '{}',
  ) as Record<string, unknown>;
  expect(jsonLd).toMatchObject({
    '@type': 'NewsArticle',
    headline: 'Le budget 2027 adopté en Conseil des ministres',
    datePublished: '2026-12-09T08:00:00.000Z',
    author: { '@type': 'Person', name: 'Awa Traoré' },
    publisher: { name: 'Office de Radio et Télévision du Mali' },
  });
});

// Plan du site.
test('le plan du site liste les pages et les articles publiés', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.ok()).toBe(true);
  const xml = await response.text();
  expect(xml).toContain('<loc>http://127.0.0.1:3100/articles/budget-2027-adopte</loc>');
  expect(xml).toContain('<loc>http://127.0.0.1:3100/categories/economie</loc>');
  expect(xml).toContain('<loc>http://127.0.0.1:3100/regions/kayes</loc>');
  // Les 15 articles de la fausse API.
  expect(xml.match(/\/articles\/[a-z0-9-]+<\/loc>/g)).toHaveLength(15);
});

// robots.txt.
test('robots.txt ouvre le site et annonce le plan', async ({ request }) => {
  const text = await (await request.get('/robots.txt')).text();
  expect(text).toContain('Allow: /');
  expect(text).toContain('Disallow: /api/');
  expect(text).toContain('Sitemap: http://127.0.0.1:3100/sitemap.xml');
});

// Redirections de l'ancien site.
test('une ancienne adresse redirige en 301 vers sa nouvelle page', async ({ page, request }) => {
  // Réponse brute, sans suivre la redirection.
  const response = await request.get('/index.php?option=com_content&id=12', { maxRedirects: 0 });
  expect(response.status()).toBe(301);
  expect(response.headers()['location']).toMatch(/\/articles\/budget-2027-adopte$/);
  // Redirection temporaire.
  const temporary = await request.get('/actualites/economie', { maxRedirects: 0 });
  expect(temporary.status()).toBe(302);
  // Dans le navigateur, on arrive sur l'article.
  await page.goto('/index.php?option=com_content&id=12');
  await expect(page).toHaveURL('/articles/budget-2027-adopte');
});

// Rafraîchissement après publication.
test('le site montre un article modifié dès que l’API appelle /api/revalidate', async ({
  page,
  request,
}) => {
  // Page en cache.
  await page.goto('/articles/budget-2027-adopte');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Le budget 2027 adopté en Conseil des ministres',
  );
  // La rédaction corrige le titre : tant que l'API ne prévient pas, le cache reste servi.
  await renameArticle(request, 'budget-2027-adopte', 'Loi de finances 2027 : le budget adopté');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Le budget 2027 adopté en Conseil des ministres',
  );
  // L'API prévient le site (comme après une publication).
  const response = await revalidate(request, undefined, ['articles']);
  expect(response.status()).toBe(200);
  // La page et l'accueil montrent le nouveau titre.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Loi de finances 2027 : le budget adopté',
  );
  await page.goto('/');
  await expect(
    page.getByRole('region', { name: 'Derniers articles' }).getByRole('link', {
      name: 'Loi de finances 2027 : le budget adopté',
    }),
  ).toBeVisible();
});

// Route protégée.
test('la route /api/revalidate refuse un mauvais secret', async ({ request }) => {
  const response = await revalidate(request, 'mauvais-secret');
  expect(response.status()).toBe(401);
  // Contenu inconnu refusé même avec le bon secret.
  const unknown = await revalidate(request, undefined, ['tout']);
  expect(unknown.status()).toBe(400);
});
