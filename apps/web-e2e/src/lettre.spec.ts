// Pages ouvertes depuis les courriels de la lettre d'information.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Jeton accepté par la fausse API.
import { resetSite, VALID_TOKEN } from './support/fake-api';

// Chaque test repart des données de départ.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// Confirmation.
test('le lien du courriel confirme l’inscription après un clic', async ({ page }) => {
  await page.goto(`/newsletter/confirmation#token=${VALID_TOKEN}`);
  // Rien ne part sans action de la personne (les antivirus ouvrent parfois les liens).
  await page.getByRole('button', { name: 'Confirmer mon inscription' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(/inscription est confirmée/);
});

// Lien expiré.
test('un lien expiré l’explique sans jargon', async ({ page }) => {
  await page.goto('/newsletter/desinscription#token=jeton-expire-0123456789-abcdef');
  await page.getByRole('button', { name: 'Me désinscrire' }).click();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(/n’est plus valable/);
});

// Lien sans jeton.
test('un lien incomplet est signalé', async ({ page }) => {
  await page.goto('/newsletter/confirmation');
  await expect(page.getByText('Ce lien est incomplet.')).toBeVisible();
});
