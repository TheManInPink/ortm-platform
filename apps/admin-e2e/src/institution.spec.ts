// Back-office de l'étape 6 sur la vraie API et PostgreSQL : réglages du site, communiqués,
// documents de la Direction, redirections, comptes et permissions, journal d'audit.
// Puis les refus de permission : liens cachés, page « Accès refusé », et requêtes forgées
// refusées par l'API (permission manquante, élévation interdite, rang insuffisant).

// Outils de test de Playwright.
import { expect, test, type Page } from '@playwright/test';
// Codes de double authentification, calculés comme le ferait une application sur téléphone.
import { generate } from 'otplib';
// Outils du parcours.
import { ACCOUNTS, e2ePassword, forge, login, PDF, PNG, resetData } from './support/parcours';

// Titres et adresses créés par le parcours.
const COMMUNIQUE = 'Communiqué du Conseil des ministres du 10 décembre 2026';
const TENDER = 'Acquisition de deux émetteurs FM pour Kayes';
const OLD_PATH = '/2019/03/appel-offres-emetteurs';

// Adresse d'une route de la vraie API (ce que le site public reçoit).
function apiUrl(path: string): string {
  const base = process.env['REAL_API_URL'];
  if (!base) throw new Error('REAL_API_URL manque : lancez les tests avec playwright.config.mts');
  return `${base}/api/v1${path}`;
}

// Navigation principale du back-office.
function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Navigation principale' });
}

// Identifiant UUID lu dans l'adresse de la page.
function idInUrl(page: Page): string {
  const id = /\/([0-9a-f-]{36})(\?|$)/.exec(page.url())?.[1];
  if (!id) throw new Error(`Pas d’identifiant dans ${page.url()}`);
  return id;
}

// Les étapes de l'administratrice partagent une seule page : la double authentification
// n'est activée qu'une fois, et un même code ne peut pas servir deux fois de suite.
test.describe.serial('back-office de l’administratrice', () => {
  // Page partagée par les étapes.
  let page: Page;

  // Données propres, connexion et activation de la double authentification.
  test.beforeAll(async ({ browser }, testInfo) => {
    // Remise à zéro et première connexion : plus long qu'un test ordinaire.
    test.setTimeout(120_000);
    resetData();
    page = await browser.newPage({ baseURL: testInfo.project.use.baseURL });
    await login(page, ACCOUNTS.admin.username, e2ePassword());
    // Écran obligatoire pour un rôle d'administration.
    await expect(page).toHaveURL(/\/compte\/double-authentification\?obligatoire=1/);
    await page.getByRole('button', { name: 'Configurer la double authentification' }).click();
    const secret = (await page.getByTestId('cle-mfa').innerText()).replace(/\s/g, '');
    await page.getByLabel('Code affiché par l’application').fill(await generate({ secret }));
    await page.getByRole('button', { name: 'Activer' }).click();
    await page.getByLabel('J’ai rangé ces codes en lieu sûr.').check();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: `Bonjour ${ACCOUNTS.admin.name}` }),
    ).toBeVisible();
  });

  // Page fermée à la fin.
  test.afterAll(async () => {
    await page.close();
  });

  test('les réglages changent le logo, les coordonnées et les réseaux du site', async () => {
    await nav(page).getByRole('link', { name: 'Réglages', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Réglages du site' })).toBeVisible();
    // Logo : image et description.
    const logo = page.getByRole('group', { name: 'Logo' });
    await logo
      .getByLabel('Nouvelle image')
      .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await logo.getByLabel('Description de l’image').fill('Logo de l’ORTM');
    await logo.getByRole('button', { name: 'Téléverser l’image' }).click();
    await expect(logo.getByText('Logo téléversé.', { exact: false })).toBeVisible();
    // Coordonnées et réseau X.
    await page.getByLabel('Téléphone').fill('+223 20 22 47 27');
    await page.getByLabel('Compte X').fill('https://x.com/ortm_officiel');
    await page.getByRole('button', { name: 'Enregistrer les réglages' }).click();
    await expect(page.getByText('Réglages enregistrés.', { exact: false })).toBeVisible();
    // Ce que le site public reçoit de l'API.
    const published = (await (await page.request.get(apiUrl('/settings'))).json()) as Record<
      string,
      unknown
    >;
    expect(published).toMatchObject({
      'contact.phone': '+223 20 22 47 27',
      'social.x': 'https://x.com/ortm_officiel',
    });
    expect(published['site.logoUrl']).toEqual(expect.any(String));
  });

  test('un communiqué est créé avec sa pièce jointe et publié', async () => {
    await nav(page).getByRole('link', { name: 'Communiqués', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Communiqués du Conseil des ministres' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Nouveau communiqué' }).click();
    await page.getByLabel('Titre').fill(COMMUNIQUE);
    await page.getByLabel('Date de la séance').fill('2026-12-10');
    await page.getByLabel(/^Texte/).fill('<p>Le Conseil des ministres s’est réuni.</p>');
    // Pièce jointe en PDF.
    const attachment = page.getByRole('group', { name: 'Pièce jointe' });
    await attachment
      .getByLabel('Nouveau fichier')
      .setInputFiles({ name: 'communique.pdf', mimeType: 'application/pdf', buffer: PDF });
    await attachment.getByRole('button', { name: 'Téléverser le fichier' }).click();
    await expect(attachment.getByText('communique.pdf')).toBeVisible();
    // Publication directe.
    await page.getByLabel('Statut').selectOption('PUBLIE');
    await page.getByRole('button', { name: 'Créer le communiqué' }).click();
    await expect(page).toHaveURL(/\/communiques\/[0-9a-f-]{36}\?enregistre=1$/);
    await expect(page.getByText('Communiqué créé.')).toBeVisible();
    // La liste filtrée par jour, mois et année le retrouve, publié.
    await page.goto('/communiques?jour=10&mois=12&annee=2026');
    await expect(page.getByRole('row', { name: new RegExp(COMMUNIQUE) })).toContainText('Publié');
  });

  test('un appel d’offres exige son fichier pour être publié', async () => {
    await nav(page).getByRole('link', { name: 'Direction', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Documents de la Direction' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Nouveau document' }).click();
    await page.getByLabel('Type de document').selectOption('APPEL_OFFRES');
    await page.getByLabel('Titre').fill(TENDER);
    await page.getByLabel('Présentation').fill('Fourniture de deux émetteurs FM de 1 kW.');
    await page.getByLabel('Région (facultative)').selectOption({ label: 'Kayes' });
    await page.getByLabel('Date limite de dépôt').fill('2027-01-31T17:00');
    await page.getByLabel('Statut').selectOption('PUBLIE');
    // Sans fichier, l'API refuse la publication.
    await page.getByRole('button', { name: 'Créer le document' }).click();
    await expect(page.getByText('Un fichier est obligatoire pour publier')).toBeVisible();
    // Avec le fichier, le document est créé.
    const file = page.getByRole('group', { name: 'Fichier à télécharger' });
    await file
      .getByLabel('Nouveau fichier')
      .setInputFiles({ name: 'dao-emetteurs.pdf', mimeType: 'application/pdf', buffer: PDF });
    await file.getByRole('button', { name: 'Téléverser le fichier' }).click();
    await expect(file.getByText('dao-emetteurs.pdf')).toBeVisible();
    await page.getByRole('button', { name: 'Créer le document' }).click();
    await expect(page).toHaveURL(/\/direction\/[0-9a-f-]{36}\?enregistre=1$/);
    await expect(page.getByText('Document créé.')).toBeVisible();
    // La date limite relue est la même, à l'heure de l'ordinateur.
    await expect(page.getByLabel('Date limite de dépôt')).toHaveValue('2027-01-31T17:00');
    // Filtres de la liste.
    await page.goto('/direction?type=APPEL_OFFRES&statut=PUBLIE');
    await expect(page.getByRole('row', { name: new RegExp(TENDER) })).toContainText('Publié');
  });

  test('une redirection est créée, suivie par l’API, puis supprimée', async () => {
    await nav(page).getByRole('link', { name: 'Redirections', exact: true }).click();
    // Une adresse du nouveau site est refusée dès la saisie.
    await page.getByLabel('Ancienne adresse').fill('/direction/tarifs');
    await page.getByLabel('Nouvelle adresse').fill('/direction');
    await page.getByRole('button', { name: 'Enregistrer la redirection' }).click();
    await expect(page.getByText('Cette adresse est déjà une page du nouveau site')).toBeVisible();
    // Ancienne adresse de l'ancien site.
    await page.getByLabel('Ancienne adresse').fill(OLD_PATH);
    await page.getByRole('button', { name: 'Enregistrer la redirection' }).click();
    await expect(page.getByText(`${OLD_PATH} renvoie maintenant vers /direction.`)).toBeVisible();
    const row = page.getByRole('row', { name: new RegExp(OLD_PATH) });
    await expect(row).toContainText('Définitive');
    // Le site public la reçoit de l'API.
    const resolve = () =>
      page.request.get(apiUrl(`/redirects/resolve?path=${encodeURIComponent(OLD_PATH)}`));
    expect(await (await resolve()).json()).toEqual({ toPath: '/direction', statusCode: 301 });
    // Suppression, après confirmation.
    await row.getByRole('button', { name: /^Supprimer/ }).click();
    await page
      .getByRole('alertdialog', { name: 'Supprimer cette redirection ?' })
      .getByRole('button', { name: 'Supprimer', exact: true })
      .click();
    await expect(row).toHaveCount(0);
    expect((await resolve()).status()).toBe(404);
  });

  test('un compte est invité et reçoit une permission limitée dans le temps', async () => {
    await nav(page).getByRole('link', { name: 'Comptes', exact: true }).click();
    await page.getByRole('link', { name: 'Nouveau compte' }).click();
    // Seuls les rôles de rang inférieur sont proposés.
    await expect(
      page.getByLabel('Rôle').getByRole('option', { name: 'Administrateur' }),
    ).toHaveCount(0);
    await page.getByLabel('Nom affiché').fill('Kadiatou Sangaré');
    await page.getByLabel('Adresse électronique').fill('k.sangare@ortm.test');
    await page.getByLabel('Nom d’utilisateur').fill('k.sangare');
    await page.getByLabel('Fonction (facultative)').fill('Assistante de direction');
    await page.getByLabel('Rôle').selectOption('PERSONNEL');
    await page.getByRole('button', { name: 'Créer le compte et envoyer l’invitation' }).click();
    await expect(page).toHaveURL(/\/comptes\/[0-9a-f-]{36}\?invite=1$/);
    await expect(
      page.getByText('Compte créé. L’invitation est partie à k.sangare@ortm.test.'),
    ).toBeVisible();
    const userId = idInUrl(page);
    // Permission individuelle jusqu'à la fin de 2027.
    const grants = page.getByRole('form', { name: 'Permissions individuelles' });
    await grants.getByLabel(/Gérer les documents de la Direction/).check();
    await grants.getByLabel('Jusqu’au (facultatif)').fill('2027-12-31');
    await grants.getByRole('button', { name: 'Enregistrer les permissions' }).click();
    await expect(grants.getByText('Permissions enregistrées.')).toBeVisible();
    await expect(
      page.getByText(/Gérer les documents de la Direction \(jusqu’au 31 déc\. 2027\)/),
    ).toBeVisible();
    // Pas d'élévation : la case de role:manage est désactivée...
    await expect(grants.getByLabel(/Modifier les permissions des rôles/)).toBeDisabled();
    // ... et une requête forgée est refusée par l'API.
    expect(
      await forge(page, 'PUT', `/bff/api/admin/users/${userId}/permissions`, {
        grants: [{ permission: 'role:manage', expiresAt: null }],
      }),
    ).toEqual({ status: 403, code: 'ELEVATION_INTERDITE' });
  });

  test('le compte du Super-Admin reste en lecture seule pour l’administratrice', async () => {
    await page.goto('/comptes?role=SUPER_ADMIN');
    await page.getByRole('link', { name: 'Super-Admin ORTM' }).click();
    await expect(
      page.getByText(
        'Ce compte est de rang égal ou supérieur au vôtre : vous ne pouvez pas le modifier.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enregistrer le compte' })).toHaveCount(0);
    // Une suspension forgée est refusée par l'API.
    expect(
      await forge(page, 'PATCH', `/bff/api/admin/users/${idInUrl(page)}`, { status: 'SUSPENDU' }),
    ).toEqual({ status: 403, code: 'RANG_INSUFFISANT' });
  });

  test('la lettre d’information part par la file de tâches, suivie dans le back-office', async () => {
    // Aucun abonné confirmé dans le parcours : le numéro se termine aussitôt préparé.
    await nav(page).getByRole('link', { name: 'Lettre d’information', exact: true }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Lettre d’information' }),
    ).toBeVisible();
    const form = page.getByRole('form', { name: 'Nouveau numéro' });
    await form.getByLabel('Objet').fill('Programmes de la semaine');
    await form.getByLabel('Texte').fill('Bonjour,\n\nVoici les programmes de la semaine.');
    await form.getByRole('button', { name: 'Envoyer aux abonnés' }).click();
    // Confirmation obligatoire : l'envoi ne s'annule pas.
    const dialog = page.getByRole('alertdialog', { name: 'Envoyer ce numéro ?' });
    await expect(dialog).toContainText('aucun abonné confirmé pour l’instant');
    await dialog.getByRole('button', { name: 'Confirmer l’envoi' }).click();
    await expect(form.getByRole('status')).toContainText('part vers les abonnés');
    // La page se relit seule pendant l'envoi : le numéro finit « Envoyé ».
    const row = page.getByRole('row', { name: /Programmes de la semaine/ });
    await expect(row.getByRole('cell', { name: 'Envoyé', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    // La file de tâches : trois files, aucune tâche abandonnée.
    await nav(page).getByRole('link', { name: 'File de tâches', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'File de tâches' })).toBeVisible();
    for (const label of [
      'Analyse antivirus des fichiers',
      'Préparation de la lettre d’information',
      'Envoi de la lettre d’information',
    ])
      await expect(page.getByRole('rowheader', { name: label })).toBeVisible();
    await expect(page.getByText('Aucune tâche abandonnée.')).toBeVisible();
  });

  test('le journal d’audit retrace les actions, filtrées par famille et par personne', async () => {
    await nav(page).getByRole('link', { name: 'Journal d’audit', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Journal d’audit' })).toBeVisible();
    // Famille « Comptes ».
    await page.getByLabel('Famille d’actions').selectOption({ label: 'Comptes' });
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await expect(page).toHaveURL(/action=compte\./);
    await expect(page.getByRole('cell', { name: 'compte.creer' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'compte.permissions' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'redirection.enregistrer' })).toHaveCount(0);
    // Un nom filtre le journal sur cette personne : toutes ses actions du parcours.
    await page.getByRole('link', { name: ACCOUNTS.admin.name }).first().click();
    await expect(page.getByText('Actions d’une seule personne.')).toBeVisible();
    for (const action of [
      'parametres.modifier',
      'communique.creer',
      'document.creer',
      'redirection.supprimer',
      'lettre.envoyer',
    ])
      await expect(page.getByRole('cell', { name: action })).toBeVisible();
  });
});

// Refus de permission, avec des comptes sans droits d'administration (pas de double
// authentification exigée pour eux).
test.describe('refus de permission', () => {
  test('l’éditeur ne voit ni les réglages, ni les comptes, ni le journal', async ({ page }) => {
    await login(page, ACCOUNTS.editeur.username, e2ePassword());
    // Liens de la navigation : les communiqués oui, le reste non.
    await expect(nav(page).getByRole('link', { name: 'Communiqués', exact: true })).toBeVisible();
    for (const name of [
      'Direction',
      'Comptes',
      'Redirections',
      'Abonnés',
      'Lettre d’information',
      'File de tâches',
      'Journal d’audit',
      'Réglages',
    ])
      await expect(nav(page).getByRole('link', { name, exact: true })).toHaveCount(0);
    // Adresse tapée à la main : une page explique quelle permission manque.
    for (const [path, permission] of [
      ['/reglages', 'Modifier les paramètres globaux du site'],
      ['/comptes', 'Consulter les comptes'],
      ['/journal', 'Consulter le journal d’audit'],
      ['/direction/nouveau', 'Gérer les documents de la Direction'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible();
      await expect(page.getByRole('main').getByRole('alert')).toContainText(`« ${permission} »`);
    }
    // Requêtes forgées : passées par le BFF, refusées par l'API.
    expect(
      await forge(page, 'PATCH', '/bff/api/admin/settings', { 'site.name': 'Piraté' }),
    ).toEqual({ status: 403, code: 'INTERDIT' });
    expect(
      await forge(page, 'PUT', '/bff/api/admin/redirects', {
        fromPath: '/ancienne-page',
        toPath: '/articles',
        permanent: true,
      }),
    ).toEqual({ status: 403, code: 'INTERDIT' });
  });

  test('la régie, sans droit sur les communiqués, est refusée aussi', async ({ page }) => {
    await login(page, ACCOUNTS.regie.username, e2ePassword());
    await expect(nav(page).getByRole('link', { name: 'Communiqués', exact: true })).toHaveCount(0);
    await page.goto('/communiques');
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      '« Gérer les communiqués du Conseil des ministres »',
    );
    expect(
      await forge(page, 'POST', '/bff/api/admin/communiques', {
        title: 'Communiqué forgé',
        sessionDate: '2026-12-10',
        body: '<p>Texte</p>',
        documentId: null,
        status: 'PUBLIE',
      }),
    ).toEqual({ status: 403, code: 'INTERDIT' });
  });
});
