// Audiovisuel du site public : journaux, émissions, radios, rubrique Sport, directs et replays.
// Les lecteurs ne démarrent jamais seuls, un flux en panne affiche « Flux indisponible », et le
// lecteur est nettoyé quand on change de page. Le lecteur YouTube est remplacé par une page
// locale (aucun appel à Internet pendant les tests).

// Outils de test de Playwright.
import { expect, test, type Page } from '@playwright/test';
// Commandes de la fausse API.
import {
  fakeApiState,
  resetSite,
  revalidate,
  setLiveStatus,
  stubYouTube,
} from './support/fake-api';

// Données de départ, cache vidé, et lecteur YouTube local.
test.beforeEach(async ({ page, request }) => {
  await resetSite(request);
  await stubYouTube(page);
});

// État d'une balise audio ou vidéo, lu dans le navigateur. Le code est passé en texte : ce projet
// n'a pas les types du DOM.
async function mediaState(page: Page, selector: string) {
  return page.evaluate<{ autoplay: boolean; paused: boolean; preload: string | null }>(
    `(() => {
      const media = document.querySelector(${JSON.stringify(selector)});
      return { autoplay: media.autoplay, paused: media.paused, preload: media.getAttribute('preload') };
    })()`,
  );
}

// Navigation principale.
test('la navigation mène aux pages de l’audiovisuel', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  for (const { name, path } of [
    { name: 'Journaux', path: '/journaux' },
    { name: 'Émissions', path: '/emissions' },
    { name: 'Directs', path: '/directs' },
    { name: 'Radios', path: '/radios' },
    { name: 'Sport', path: '/sport' },
  ])
    await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', path);
  // Le héros mène à la page du direct et à la page des journaux du jour.
  const hero = page.getByRole('region', { name: /L’essentiel/ });
  await hero.getByRole('link', { name: 'Session plénière en direct' }).click();
  await expect(page).toHaveURL('/directs/session-assemblee');
  await page.goBack();
  await hero.getByRole('link', { name: 'Journal de 13 heures' }).click();
  await expect(page).toHaveURL('/journaux?creneau=jt-13h&date=2026-12-10');
  await expect(page.getByRole('heading', { level: 2, name: '1 journal' })).toBeVisible();
});

// Journaux télévisés.
test('les journaux se filtrent par chaîne, créneau et date', async ({ page }) => {
  await page.goto('/journaux');
  await expect(page.getByRole('heading', { level: 1, name: 'Journaux télévisés' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: '4 journaux' })).toBeVisible();
  // Chaîne.
  await page.getByLabel('Chaîne').selectOption({ label: 'ORTM 2' });
  await page.getByRole('button', { name: 'Filtrer' }).click();
  await expect(page).toHaveURL('/journaux?chaine=ortm2');
  await expect(page.getByRole('heading', { level: 2, name: '1 journal' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Kibaru du 9 décembre' })).toBeVisible();
  // Réinitialisation, puis date de diffusion.
  await page.getByRole('link', { name: 'Réinitialiser les filtres' }).click();
  await expect(page).toHaveURL('/journaux');
  await page.getByLabel('Date de diffusion').fill('2026-12-09');
  await page.getByRole('button', { name: 'Filtrer' }).click();
  await expect(page).toHaveURL('/journaux?date=2026-12-09');
  await expect(page.getByRole('heading', { level: 2, name: '2 journaux' })).toBeVisible();
  // Créneau, par l'adresse.
  await page.goto('/journaux?creneau=jt-13h');
  await expect(page.getByRole('heading', { level: 2, name: '2 journaux' })).toBeVisible();
  // Valeurs impossibles et champs vides : retour à l'adresse propre.
  await page.goto('/journaux?date=2026-02-31&chaine=');
  await expect(page).toHaveURL('/journaux');
});

// Lecteur chargé au clic, sans lecture automatique.
test('le lecteur d’un journal n’arrive qu’au clic, sans lecture automatique', async ({ page }) => {
  await page.goto('/journaux?date=2026-12-10');
  const title = 'Lecteur vidéo : Journal de 13 heures';
  // Avant le clic : pas de lecteur YouTube dans la page.
  await expect(page.getByTitle(title)).toHaveCount(0);
  await page.getByRole('button', { name: 'Regarder : Journal de 13 heures' }).click();
  // Après : le cadre youtube-nocookie, avec autoplay=0 et sans permission de lecture seule.
  const frame = page.getByTitle(title);
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute(
    'src',
    'https://www.youtube-nocookie.com/embed/ORTMjt13h10?autoplay=0&rel=0&playsinline=1',
  );
  await expect(frame).not.toHaveAttribute('allow', /autoplay/);
});

// Émissions : un onglet par chaîne.
test('les émissions ont un onglet « Tout » puis un onglet par chaîne', async ({ page }) => {
  await page.goto('/emissions');
  const tabs = page.getByRole('navigation', { name: 'Chaînes' }).getByRole('link');
  await expect(tabs).toHaveText([
    'Tout',
    'ORTM 1',
    'ORTM 2',
    'Radio Mali',
    'Chaîne 2',
    'Radio Rurale',
  ]);
  await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 2, name: /Toutes les émissions/ })).toBeVisible();
  // Onglet de la Chaîne 2.
  await tabs.filter({ hasText: 'Chaîne 2' }).click();
  await expect(page).toHaveURL('/emissions?chaine=radiochaine2');
  await expect(tabs.filter({ hasText: 'Chaîne 2' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('main').getByRole('heading', { level: 3 })).toHaveText([
    'Belle époque',
    'Magazine des Sports',
  ]);
  // Une radio : lien vers son direct.
  await expect(page.getByRole('link', { name: 'Écouter Chaîne 2 en direct' })).toHaveAttribute(
    'href',
    '/radios/radiochaine2',
  );
  // Chaîne inconnue : retour à « Tout ».
  await page.goto('/emissions?chaine=chaine-inconnue');
  await expect(page).toHaveURL('/emissions');
});

// Émission de radio : épisodes en audio, avec transcription.
test('un épisode de radio se réécoute avec le lecteur audio du navigateur', async ({ page }) => {
  await page.goto('/emissions/belle-epoque');
  await expect(page.getByRole('heading', { level: 1, name: 'Belle époque' })).toBeVisible();
  await expect(page.getByText('Présentée par Aguibou Coulibaly')).toBeVisible();
  // Transcription repliée.
  await page.getByText('Lire la transcription').click();
  await expect(page.getByText('Bonsoir et bienvenue dans Belle époque.')).toBeVisible();
  // Lecteur audio, au clic, qui ne démarre pas seul.
  await page.getByRole('button', { name: 'Écouter : Les orchestres des années 1970' }).click();
  await expect(page.getByLabel('Écouter : Les orchestres des années 1970')).toBeVisible();
  expect(await mediaState(page, 'audio')).toEqual({
    autoplay: false,
    paused: true,
    preload: 'none',
  });
});

// Radios.
test('une radio s’écoute en direct, sans démarrer toute seule', async ({ page }) => {
  await page.goto('/radios');
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
    'Radio Mali',
    'Chaîne 2',
    'Radio Rurale',
  ]);
  await page.getByRole('link', { name: 'Radio Mali' }).click();
  await expect(page).toHaveURL('/radios/radiomali');
  // Balise audio du navigateur, branchée sur le flux, à l'arrêt.
  const player = page.getByLabel('Écouter : Radio Mali en direct');
  await expect(player).toHaveAttribute('src', /\/flux\/radio-mali\.wav$/);
  expect(await mediaState(page, 'audio')).toEqual({
    autoplay: false,
    paused: true,
    preload: 'none',
  });
  // Ses émissions.
  await expect(page.getByRole('link', { name: 'Grand Dialogue' })).toBeVisible();
  // Radio sans flux : un message et un lien vers les émissions.
  await page.goto('/radios/radiorural');
  await expect(
    page.getByText('Le direct de Radio Rurale n’est pas encore disponible'),
  ).toBeVisible();
});

// Flux HLS en panne. Le navigateur est forcé à passer par hls.js (certains Chromium lisent le
// HLS tout seuls), et on vérifie que hls.js n'est téléchargé que par cette page.
test('un flux HLS en panne affiche « Flux indisponible », Réessayer et le lien du replay', async ({
  page,
  request,
}) => {
  // Le navigateur dit ne pas savoir lire le HLS.
  await page.addInitScript('HTMLMediaElement.prototype.canPlayType = () => ""');
  // Fichiers JavaScript reçus qui contiennent hls.js (reconnu à l'un de ses codes d'erreur).
  // La lecture du corps est asynchrone : on garde chaque lecture pour l'attendre avant de compter.
  let hlsDownloads = 0;
  const reads: Promise<void>[] = [];
  page.on('response', (response) => {
    if (!/\/_next\/static\/.+\.js/.test(response.url())) return;
    reads.push(
      response
        .text()
        .catch(() => '')
        .then((body) => {
          if (body.includes('manifestLoadError')) hlsDownloads += 1;
        }),
    );
  });
  // Radio au flux audio simple : hls.js n'est pas téléchargé.
  await page.goto('/radios/radiomali');
  await expect(page.getByLabel('Écouter : Radio Mali en direct')).toBeVisible();
  await page.waitForLoadState('load');
  await Promise.all(reads);
  expect(hlsDownloads).toBe(0);
  // Radio au flux HLS : hls.js arrive, lit la liste du flux, et constate la panne.
  await page.goto('/radios/radiochaine2');
  // Message du lecteur (on ignore l'annonceur de pages de Next.js, qui a aussi le rôle alert).
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Flux indisponible', { timeout: 15_000 });
  await Promise.all(reads);
  expect(hlsDownloads).toBeGreaterThan(0);
  const before = (await fakeApiState(request)).hlsRequests;
  expect(before).toBeGreaterThan(0);
  // Réessayer redemande le flux, qui est toujours en panne.
  await alert.getByRole('button', { name: 'Réessayer' }).click();
  await expect.poll(async () => (await fakeApiState(request)).hlsRequests).toBeGreaterThan(before);
  await expect(alert).toContainText('Flux indisponible', { timeout: 15_000 });
  // Lien vers les émissions de la radio, à réécouter.
  await page.getByRole('link', { name: 'Réécouter les émissions' }).click();
  await expect(page).toHaveURL('/emissions?chaine=radiochaine2');
});

// Nettoyage du lecteur.
test('changer de page arrête le lecteur et ferme le flux', async ({ page }) => {
  await page.goto('/radios/radiomali');
  await expect(page.getByLabel('Écouter : Radio Mali en direct')).toHaveAttribute('src', /wav$/);
  // On garde une référence vers la balise, puis on change de page sans recharger.
  await page.evaluate('window.lecteurTeste = document.querySelector("audio")');
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Journaux' })
    .click();
  await expect(page).toHaveURL('/journaux');
  // La balise a quitté la page, elle est à l'arrêt et n'a plus de source.
  expect(
    await page.evaluate<{ inPage: boolean; paused: boolean; src: string | null }>(
      '({ inPage: window.lecteurTeste.isConnected, paused: window.lecteurTeste.paused, src: window.lecteurTeste.getAttribute("src") })',
    ),
  ).toEqual({ inPage: false, paused: true, src: null });
});

// Rubrique Sport.
test('la rubrique Sport réunit les émissions sportives et les articles de sport', async ({
  page,
}) => {
  await page.goto('/sport');
  const programs = page.getByRole('region', { name: /Émissions sportives/ });
  await expect(programs.getByRole('heading', { level: 3 })).toHaveText([
    'Performance',
    'Magazine des Sports',
  ]);
  const articles = page.getByRole('region', { name: 'Actualité du sport' });
  await expect(articles.getByRole('article')).toHaveCount(4);
  await articles.getByRole('link', { name: 'Tous les articles de sport' }).click();
  await expect(page).toHaveURL('/categories/sport');
});

// Page des directs.
test('la page des directs montre le direct en cours, les annonces et les replays', async ({
  page,
}) => {
  await page.goto('/directs');
  await expect(
    page.getByRole('region', { name: 'En direct' }).getByRole('link', {
      name: 'Session plénière en direct',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'À venir' }).getByRole('link', {
      name: 'Conférence de presse du Gouvernement',
    }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: /Replays/ })
      .getByRole('link', { name: 'Match des Aigles du Mali' }),
  ).toBeVisible();
  // Un direct en test privé reste invisible, même par son adresse.
  await expect(page.getByText('Essai technique')).toHaveCount(0);
  const hidden = await page.goto('/directs/essai-technique');
  expect(hidden?.status()).toBe(404);
});

// Même adresse du début à la fin.
test('la page d’un direct devient celle de son replay, à la même adresse', async ({
  page,
  request,
}) => {
  const path = '/directs/conference-de-presse';
  const title = 'Lecteur vidéo : Conférence de presse du Gouvernement';
  // Change le statut, et l'API prévient le site comme après une action de la régie.
  const move = async (status: string) => {
    await setLiveStatus(request, 'conference-de-presse', status);
    expect((await revalidate(request, undefined, ['directs'])).ok()).toBe(true);
    await page.reload();
  };
  // Annonce.
  await page.goto(path);
  await expect(page.getByText('À venir', { exact: true })).toBeVisible();
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Le direct n’a pas encore commencé.',
  );
  await expect(page.getByTitle(title)).toHaveCount(0);
  // Début : le lecteur apparaît.
  await move('EN_DIRECT');
  await expect(page.getByText('En direct', { exact: true })).toBeVisible();
  await expect(page.getByTitle(title)).toHaveAttribute(
    'src',
    /youtube-nocookie\.com\/embed\/ORTMlive002\?autoplay=0/,
  );
  // Fin : le replay se prépare.
  await move('TERMINE');
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    'Le replay est en cours de préparation.',
  );
  await expect(page.getByTitle(title)).toHaveCount(0);
  // Replay prêt, toujours à la même adresse.
  await move('REPLAY_DISPONIBLE');
  await expect(page).toHaveURL(path);
  await expect(page).toHaveTitle('Replay : Conférence de presse du Gouvernement · ORTM');
  await expect(page.getByText('Replay', { exact: true })).toBeVisible();
  await expect(page.getByTitle(title)).toBeVisible();
});
