// Régie des directs sur la vraie API et PostgreSQL, avec le fournisseur simulé
// (LIVE_PROVIDER=fake, réglé par tools/e2e-api.mjs) : aucun appel à YouTube.
// Un technicien de la régie (« Autre personnel » avec les droits live:create et live:operate)
// planifie un direct, affiche et copie la clé, teste, démarre puis termine. Un second direct
// est annulé. L'état d'un onglet suit tout seul ce qui est fait dans un autre.

// Outils de test de Playwright.
import { expect, test, type Page } from '@playwright/test';
// Outils du parcours.
import { ACCOUNTS, e2ePassword, login, resetData } from './support/parcours';

// Titres des directs du parcours.
const TITLE = 'Session plénière de l’Assemblée nationale';
const TITLE_CANCELLED = 'Conférence de presse annulée';
// Date de début : dans le futur, à l'heure de l'ordinateur.
const START = '2027-06-01T10:00';

// Planifie un direct depuis la régie et ouvre sa fiche.
async function plan(page: Page, title: string) {
  await page.goto('/directs');
  await page.getByRole('link', { name: 'Planifier un direct' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Planifier un direct' })).toBeVisible();
  await page.getByLabel('Titre').fill(title);
  await page.getByLabel('Chaîne').selectOption({ label: 'ORTM 1' });
  await page.getByLabel('Début prévu').fill(START);
  await page.getByRole('button', { name: 'Planifier le direct' }).click();
  // La fiche du nouveau direct s'ouvre.
  await expect(page).toHaveURL(/\/directs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByTestId('statut-direct')).toHaveText('Planifié');
}

// Les étapes dépendent les unes des autres.
test.describe.serial('régie des directs', () => {
  // Données propres avant la régie.
  test.beforeAll(() => resetData());

  // Connexion du technicien avant chaque étape.
  test.beforeEach(async ({ page }) => {
    await login(page, ACCOUNTS.regie.username, e2ePassword());
  });

  test('le technicien planifie un direct, copie la clé, teste, démarre et termine', async ({
    page,
    context,
  }) => {
    // Le presse-papiers est permis pour ce test.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // La régie est dans la navigation, la liste est vide.
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Directs' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Régie des directs' })).toBeVisible();
    await expect(page.getByText('Aucun direct pour l’instant.')).toBeVisible();
    // Planification.
    await plan(page, TITLE);
    // La clé n'est demandée qu'au clic.
    await expect(page.getByLabel('Clé de diffusion')).toHaveCount(0);
    await page.getByRole('button', { name: 'Afficher la clé de diffusion' }).click();
    const key = page.getByLabel('Clé de diffusion');
    await expect(key).toHaveValue(/^simulation-/);
    await expect(page.getByLabel('Adresse du serveur')).toHaveValue(
      'rtmp://simulation.invalid/live',
    );
    // Copie, vérifiée dans le presse-papiers du navigateur.
    await page.getByRole('button', { name: 'Copier la clé' }).click();
    await expect(page.getByText('Clé copiée.')).toBeVisible();
    expect(await page.evaluate<string>('navigator.clipboard.readText()')).toBe(
      await key.inputValue(),
    );
    // La clé disparaît de la page.
    await page.getByRole('button', { name: 'Masquer la clé' }).click();
    await expect(page.getByLabel('Clé de diffusion')).toHaveCount(0);
    // Test privé.
    await page.getByRole('button', { name: 'Lancer le test privé' }).click();
    await expect(page.getByText(/Le test privé a commencé/)).toBeVisible();
    await expect(page.getByTestId('statut-direct')).toHaveText('En test privé');
    // Démarrage, après confirmation.
    await page.getByRole('button', { name: 'Démarrer le direct' }).click();
    await page
      .getByRole('dialog', { name: 'Démarrer le direct ?' })
      .getByRole('button', {
        name: 'Démarrer',
      })
      .click();
    await expect(page.getByTestId('statut-direct')).toHaveText('En direct');
    await expect(page.getByText('Durée')).toBeVisible();
    // Fin, après une confirmation d'alerte.
    await page.getByRole('button', { name: 'Terminer le direct' }).click();
    await page
      .getByRole('alertdialog', { name: 'Terminer le direct ?' })
      .getByRole('button', {
        name: 'Terminer',
      })
      .click();
    await expect(page.getByTestId('statut-direct')).toHaveText('Terminé, replay en préparation');
    // Plus de clé ni de commande après la fin.
    await expect(page.getByRole('button', { name: /clé|direct/ })).toHaveCount(0);
    // Le direct est dans la liste, avec son statut.
    await page.getByRole('link', { name: '← Régie des directs' }).click();
    const item = page.getByRole('list', { name: 'Directs' }).getByRole('listitem');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText(TITLE);
    await expect(item).toContainText('Terminé, replay en préparation');
  });

  test('un direct jamais diffusé peut être annulé', async ({ page }) => {
    await plan(page, TITLE_CANCELLED);
    // « Retour » ne change rien.
    await page.getByRole('button', { name: 'Annuler le direct' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Annuler ce direct ?' });
    await dialog.getByRole('button', { name: 'Retour' }).click();
    await expect(page.getByTestId('statut-direct')).toHaveText('Planifié');
    // Confirmation.
    await page.getByRole('button', { name: 'Annuler le direct' }).click();
    await dialog.getByRole('button', { name: 'Annuler le direct' }).click();
    await expect(page.getByTestId('statut-direct')).toHaveText('Annulé');
    await expect(page.getByText('Ce direct n’évolue plus.')).toBeVisible();
  });

  test('l’état se met à jour tout seul quand le direct change ailleurs', async ({
    page,
    context,
  }) => {
    // Un direct planifié, ouvert dans deux onglets.
    await plan(page, 'Direct suivi dans deux onglets');
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(other.getByTestId('statut-direct')).toHaveText('Planifié');
    // Le second onglet lance le test.
    await other.getByRole('button', { name: 'Lancer le test privé' }).click();
    await expect(other.getByTestId('statut-direct')).toHaveText('En test privé');
    // Retour sur le premier onglet : il relit l'état à son retour au premier plan ou à sa
    // prochaine relecture (toutes les 10 secondes), sans rechargement de la page.
    await page.bringToFront();
    await expect(page.getByTestId('statut-direct')).toHaveText('En test privé', {
      timeout: 20_000,
    });
    await other.close();
  });
});
