// Supervision du site public : erreurs du serveur et du navigateur, et mesures de vitesse. La
// fausse API joue le rôle de GlitchTip et garde ce qu'elle reçoit.

// Outils de test de Playwright.
import { expect, test } from '@playwright/test';
// Commandes de la fausse API.
import { fakeApiState, resetSite, setApiReady } from './support/fake-api';

// Donnée personnelle tapée par le visiteur : elle ne doit jamais arriver dans GlitchTip.
const EMAIL = 'awa.traore@ortm.test';

// Chaque test repart de zéro.
test.beforeEach(async ({ request }) => {
  await resetSite(request);
});

// Erreur pendant le rendu, sur le serveur.
test('une erreur du serveur est signalée avec l’identifiant de la requête', async ({
  page,
  request,
}) => {
  await setApiReady(request, false);
  // Recherche jamais faite, donc absente du cache, avec un courriel dans l'adresse.
  const response = await page.goto(`/articles?q=${encodeURIComponent(EMAIL)}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Contenu momentanément indisponible' }),
  ).toBeVisible();
  // L'événement porte le même identifiant que la réponse reçue par le navigateur.
  const id = response?.headers()['x-request-id'];
  await expect
    .poll(async () => (await fakeApiState(request)).errorEvents.map((event) => event.tags))
    .toContainEqual(expect.objectContaining({ service: 'web', requestId: id, source: 'render' }));
  // La référence montrée au visiteur est sur l'événement : le support peut le retrouver.
  const { errorEvents } = await fakeApiState(request);
  const digest = errorEvents.find((event) => event.tags['requestId'] === id)?.tags['digest'];
  await expect(page.getByText(`Référence de l’incident : ${digest}`)).toBeVisible();
  // Rien de ce que le visiteur a tapé n'est parti.
  expect(JSON.stringify(errorEvents)).not.toContain('awa');
});

// Erreur dans le navigateur.
test('une erreur du navigateur est signalée, sans les données de l’adresse', async ({
  page,
  request,
}) => {
  const response = await page.goto(`/articles?q=${encodeURIComponent(EMAIL)}`);
  // Erreur que personne n'attrape, lancée après le chargement.
  await page.evaluate((email) => {
    setTimeout(() => {
      throw new TypeError(`Essai pour ${email}`);
    }, 0);
  }, EMAIL);
  // On cherche l'erreur de cette page par son identifiant, lu par le navigateur dans l'en-tête
  // Server-Timing. Des erreurs du test précédent (pages préchargées pendant la panne) peuvent
  // encore arriver : on ne prend donc pas simplement la première.
  const id = response?.headers()['x-request-id'];
  const received = async () =>
    (await fakeApiState(request)).errorEvents.find((event) => event.tags['requestId'] === id);
  await expect.poll(received).toBeTruthy();
  const event = await received();
  expect(event?.tags).toEqual({
    service: 'web',
    source: 'navigateur',
    route: '/articles',
    requestId: id,
  });
  expect(event?.exception.values[0]).toMatchObject({
    type: 'TypeError',
    value: 'Essai pour [courriel]',
  });
});

// La route est publique : elle n'accepte que les pages du site.
test('les routes de supervision refusent un autre site', async ({ request }) => {
  for (const path of ['/api/erreurs', '/api/web-vitals']) {
    const response = await request.post(path, {
      headers: { origin: 'https://pirate.example', 'sec-fetch-site': 'cross-site' },
      data: {},
    });
    expect(response.status()).toBe(403);
  }
});

// Mesures de vitesse.
test('les mesures de vitesse partent quand la page est quittée', async ({ page, request }) => {
  await page.goto('/articles/budget-2027-adopte');
  // Un clic termine la mesure du plus grand élément affiché.
  await page.getByRole('heading', { level: 1 }).click();
  // La page passe à l'arrière-plan, comme quand on change d'onglet.
  await page.evaluate(`
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  `);
  await expect.poll(async () => (await fakeApiState(request)).webVitals.length).toBeGreaterThan(0);
  const batches = (await fakeApiState(request)).webVitals;
  // Type de page seulement : ni l'adresse, ni quoi que ce soit sur le visiteur.
  for (const batch of batches) {
    expect(Object.keys(batch).sort()).toEqual(['metrics', 'page', 'serverKey']);
    expect(batch.page).toBe('article');
    expect(batch.serverKey).toBe(true);
  }
  // Les mesures principales sont là.
  const names = batches.flatMap((batch) => batch.metrics.map((metric) => metric.name));
  expect(names).toEqual(expect.arrayContaining(['TTFB', 'FCP', 'LCP', 'CLS']));
});
