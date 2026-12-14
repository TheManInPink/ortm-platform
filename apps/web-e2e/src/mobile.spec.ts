// Affichage sur un téléphone de 320 pixels de large (projet « mobile-320 » de Playwright).
// WCAG 1.4.10 « Redistribution » : à cette largeur, on lit tout sans faire défiler la page de
// gauche à droite.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { resetSite, stubYouTube } from './support/fake-api';

// Pages vérifiées.
const PAGES = [
  '/',
  '/articles',
  '/articles/budget-2027-adopte',
  '/categories',
  '/regions',
  '/communiques',
  '/communiques/communique-2026-12-03',
  '/direction',
  '/direction/tarifs',
  '/journaux',
  '/emissions',
  '/radios/radiomali',
  '/directs',
  '/directs/session-assemblee',
];

// Chaque test repart des données de départ, avec un cache du site vidé : les pages
// contrôlées ont leurs vraies données.
test.beforeEach(async ({ page, request }) => {
  await resetSite(request);
  // Lecteur YouTube local.
  await stubYouTube(page);
});

// Un test par page.
for (const path of PAGES)
  test(`pas de défilement horizontal à 320 pixels sur ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('main#contenu')).toBeVisible();
    // Largeur du contenu de la page comparée à la largeur de l'écran. Le code est passé en
    // texte : il s'exécute dans le navigateur, et ce projet n'a pas les types du DOM.
    const [scrollWidth, clientWidth] = await page.evaluate<[number, number]>(
      '[document.documentElement.scrollWidth, document.documentElement.clientWidth]',
    );
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

// La navigation reste utilisable au doigt.
test('la navigation principale est visible et ses liens assez grands', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  for (const link of await nav.getByRole('link').all()) {
    const box = await link.boundingBox();
    // WCAG 2.5.8 : au moins 24 pixels de haut.
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
  }
});
