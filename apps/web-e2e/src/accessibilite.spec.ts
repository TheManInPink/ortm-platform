// Contrôle automatique d'accessibilité (WCAG 2.2 niveau AA) avec axe-core, sur chaque type de
// page. Ce fichier tourne deux fois : sur ordinateur et sur un téléphone de 320 pixels.
// axe ne trouve pas tout (environ la moitié des critères) : les parcours au clavier des autres
// fichiers et la relecture humaine complètent ce contrôle.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Moteur de contrôle d'accessibilité.
import { AxeBuilder } from '@axe-core/playwright';
// Commandes de la fausse API.
import { resetSite, stubYouTube, VALID_TOKEN } from './support/fake-api';

// Règles WCAG 2.0, 2.1 et 2.2, niveaux A et AA.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

// Pages contrôlées : une de chaque sorte.
const PAGES = [
  '/',
  '/articles',
  '/articles?categorie=economie&page=1',
  '/articles/budget-2027-adopte',
  '/categories',
  '/categories/economie',
  '/regions',
  '/regions/district-de-bamako',
  '/communiques',
  '/communiques/communique-2026-12-03',
  '/direction',
  '/direction/appels-d-offres?page=2',
  '/journaux',
  '/emissions',
  '/emissions/belle-epoque',
  '/radios',
  '/radios/radiomali',
  '/sport',
  '/directs',
  '/directs/session-assemblee',
  '/directs/match-des-aigles',
  `/newsletter/confirmation#token=${VALID_TOKEN}`,
  '/page-qui-n-existe-pas',
];

// Chaque test repart des données de départ, avec un cache du site vidé : les pages
// contrôlées ont leurs vraies données. Le lecteur YouTube est remplacé par une page locale.
test.beforeEach(async ({ page, request }) => {
  await resetSite(request);
  await stubYouTube(page);
});

// Un test par page.
for (const path of PAGES)
  test(`aucune erreur WCAG 2.2 AA détectée sur ${path}`, async ({ page }) => {
    await page.goto(path);
    // Page prête : la zone principale est là.
    await expect(page.locator('main#contenu')).toBeVisible();
    // Analyse de toute la page.
    const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    // En cas d'échec, le message liste les règles et les éléments en cause.
    expect(
      results.violations.map((violation) => ({
        regle: violation.id,
        elements: violation.nodes.map((node) => node.target.join(' ')),
      })),
    ).toEqual([]);
  });

// Le formulaire en erreur doit rester accessible lui aussi.
test('aucune erreur WCAG détectée sur le formulaire de lettre en erreur', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await footer.getByLabel('Adresse électronique').fill('pas-une-adresse');
  await footer.getByRole('button', { name: 'S’inscrire' }).click();
  await expect(footer.getByRole('status')).toHaveText(/adresse électronique valide/);
  const results = await new AxeBuilder({ page }).include('footer').withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
