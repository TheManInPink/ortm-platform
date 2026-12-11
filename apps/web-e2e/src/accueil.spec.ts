// Mise en page commune et page d'accueil : en-tête, horloge, bandeau « À LA UNE », héros,
// bloc des communiqués et pied de page avec la lettre d'information.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { fakeApiState, resetSite } from './support/fake-api';

// Fuseau du navigateur simulé : celui de Bamako.
test.use({ timezoneId: 'Africa/Bamako' });

// Chaque test repart des données de départ, avec un cache du site vidé.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// En-tête.
test('l’en-tête montre le logo des réglages et l’horloge du navigateur', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('ORTM · Office de Radio et Télévision du Mali');
  // Logo lu dans /settings, qui ramène à l'accueil.
  const logo = page.getByRole('link', {
    name: 'Office de Radio et Télévision du Mali, retour à l’accueil',
  });
  await expect(logo.getByRole('img')).toHaveAttribute('src', /\/media\/logo\.svg$/);
  // Horloge calculée dans le navigateur, avec son fuseau.
  const clock = page.getByTestId('horloge');
  await expect(clock).toContainText('(fuseau Africa/Bamako)');
  await expect(clock).toContainText(/\d{2}:\d{2}/);
});

// Héros dans l'ordre de la rédaction.
test('le héros montre le direct, puis le journal du jour, puis les articles', async ({ page }) => {
  await page.goto('/');
  const hero = page.getByRole('region', { name: /L’essentiel/ });
  const titles = hero.getByRole('heading', { level: 3 });
  await expect(titles.nth(0)).toContainText('Session plénière en direct');
  await expect(titles.nth(1)).toContainText('Journal de 13 heures');
  await expect(titles.nth(2)).toContainText('Le budget 2027 adopté en Conseil des ministres');
  // Derniers articles : 12, avec un lien vers la liste complète.
  const latest = page.getByRole('region', { name: 'Derniers articles' });
  await expect(latest.getByRole('listitem')).toHaveCount(12);
  await latest.getByRole('link', { name: 'Tous les articles' }).click();
  await expect(page).toHaveURL('/articles');
});

// Bandeau « À LA UNE ».
test('le bandeau défile, se met en pause au bouton et au clavier', async ({ page }) => {
  await page.goto('/');
  const ticker = page.getByRole('region', { name: 'À LA UNE' });
  const strip = page.getByTestId('bande-defilante');
  // Il défile au départ.
  await expect(strip).toHaveCSS('animation-play-state', 'running');
  // Bouton pause.
  await ticker.getByRole('button', { name: /Mettre en pause/ }).click();
  await expect(strip).toHaveCSS('animation-play-state', 'paused');
  // Le même bouton relance le défilement.
  await ticker.getByRole('button', { name: /Reprendre le défilement/ }).click();
  await expect(strip).toHaveCSS('animation-play-state', 'running');
  // Un titre qui reçoit le focus clavier arrête le défilement, pour être lu et suivi.
  await ticker.getByRole('link').first().focus();
  await expect(strip).toHaveCSS('animation-name', 'none');
});

// Préférence « moins d'animations ».
test('le bandeau reste immobile quand le système demande moins d’animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const ticker = page.getByRole('region', { name: 'À LA UNE' });
  await expect(page.getByTestId('bande-defilante')).toHaveCSS('animation-name', 'none');
  // Le bouton pause n'a plus de raison d'être.
  await expect(ticker.getByRole('button')).toBeHidden();
  // Les titres restent accessibles.
  await expect(ticker.getByRole('link').first()).toBeVisible();
});

// Bloc des communiqués.
test('le bloc des communiqués propose le dernier et une recherche par date', async ({ page }) => {
  await page.goto('/');
  const block = page.getByRole('complementary', { name: 'Communiqué du Conseil des ministres' });
  // Dernier communiqué, avec son fichier.
  await expect(block.getByRole('heading', { name: /03\/12\/2026/ })).toBeVisible();
  await expect(block.getByRole('link', { name: /Télécharger.*PDF, 240 Ko/ })).toHaveAttribute(
    'href',
    /\/api\/v1\/communiques\/communique-2026-12-03\/download$/,
  );
  // Recherche : novembre 2026.
  await block.getByLabel('Mois').selectOption({ label: 'novembre' });
  await block.getByLabel('Année').selectOption('2026');
  await block.getByRole('button', { name: 'Rechercher' }).click();
  // Adresse propre (sans le jour vide) et résultats.
  await expect(page).toHaveURL('/communiques?mois=11&annee=2026');
  await expect(
    page.getByRole('heading', { level: 2, name: /3 communiqués · novembre 2026/ }),
  ).toBeVisible();
});

// Pied de page.
test('le pied de page montre les coordonnées, les réseaux et l’année', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByText('Quartier du Fleuve')).toBeVisible();
  await expect(footer.getByRole('link', { name: 'contact@ortm.test' })).toHaveAttribute(
    'href',
    'mailto:contact@ortm.test',
  );
  await expect(footer.getByRole('link', { name: /YouTube/ })).toBeVisible();
  await expect(footer.getByText(`© ${new Date().getFullYear()} Office de Radio`)).toBeVisible();
});

// Lettre d'information.
test('l’inscription à la lettre vérifie la saisie puis passe par l’API', async ({
  page,
  request,
}) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  const email = footer.getByLabel('Adresse électronique');
  // Sans consentement : message clair, case marquée invalide.
  await email.fill('awa@exemple.ml');
  await footer.getByRole('button', { name: 'S’inscrire' }).click();
  await expect(footer.getByRole('status')).toHaveText(/Cochez la case/);
  await expect(footer.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true');
  // Avec consentement : demande acceptée.
  await footer.getByRole('checkbox', { name: /J’accepte/ }).check();
  await footer.getByRole('button', { name: 'S’inscrire' }).click();
  await expect(footer.getByRole('status')).toHaveText(/courriel de confirmation/);
  // L'API a reçu l'adresse, le consentement et l'adresse IP du visiteur (avec le secret).
  expect((await fakeApiState(request)).lastSubscription).toEqual({
    email: 'awa@exemple.ml',
    consent: true,
    forwardedIp: true,
  });
});
