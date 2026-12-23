// Tests de bout en bout du site public avec Playwright.
// Playwright démarre deux serveurs : la fausse API (tools/fake-api.mjs) et l'application
// compilée, branchée sur cette fausse API. Les ports sont propres aux tests, pour ne pas
// gêner un « pnpm dev:web » déjà lancé.

// Outils de configuration et appareils prédéfinis.
import { defineConfig, devices } from '@playwright/test';
// Réglages Nx : dossiers de sortie et rapport HTML.
import { nxE2EPreset } from '@nx/playwright/preset';
// Construction de chemins.
import { join } from 'node:path';

// En CI, on recommence une fois un test qui échoue, et on ne réutilise aucun serveur.
const isCI = Boolean(process.env['CI']);
// Adresse de l'application pendant les tests.
const baseURL = 'http://127.0.0.1:3100';
// Adresse de la fausse API. Elle passe aux tests par une variable d'environnement, que les
// processus de Playwright héritent (voir src/support/fake-api.ts).
const fakeApiUrl = 'http://127.0.0.1:3190';
process.env['FAKE_API_URL'] = fakeApiUrl;
// Secret de la route /api/revalidate, connu du serveur Next.js et des tests (même mécanisme).
const revalidateSecret = 'secret-des-tests-e2e-du-site-public-0123456789';
process.env['REVALIDATE_SECRET'] = revalidateSecret;
// Racine du dépôt.
const root = join(import.meta.dirname, '..', '..');

// On exporte la configuration.
export default defineConfig({
  // Réglages Nx, avec les tests dans src.
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  // Les tests changent l'état de la fausse API : ils passent l'un après l'autre.
  fullyParallel: false,
  workers: 1,
  // Une seconde chance en CI seulement.
  retries: isCI ? 1 : 0,
  use: {
    // Adresse de base de page.goto('/').
    baseURL,
    // Trace complète quand un test est rejoué, pour comprendre l'échec.
    trace: 'on-first-retry',
  },
  webServer: [
    {
      // Fausse API.
      command: 'node tools/fake-api.mjs',
      cwd: root,
      url: `${fakeApiUrl}/__test/etat`,
      env: { FAKE_API_PORT: '3190' },
      reuseExistingServer: !isCI,
    },
    {
      // Application compilée par la cible Nx « build » (voir dependsOn dans package.json).
      command: 'pnpm exec next start --port 3100 --hostname 127.0.0.1',
      cwd: join(root, 'apps', 'web'),
      url: baseURL,
      // Mode production, adresses de la fausse API (serveur et navigateur), adresse publique du
      // site, secrets de rafraîchissement et de transmission de l'adresse du visiteur.
      // APP_ENV est fixé ici : Nx charge le fichier .env du poste (APP_ENV=development), et le
      // site fermerait alors robots.txt, alors qu'en CI il n'y a pas de .env.
      env: {
        NODE_ENV: 'production',
        APP_ENV: 'production',
        API_URL: fakeApiUrl,
        PUBLIC_API_URL: fakeApiUrl,
        PUBLIC_WEB_URL: baseURL,
        REVALIDATE_SECRET: revalidateSecret,
        BFF_SHARED_SECRET: 'secret-partage-des-tests-e2e',
        // La fausse API joue aussi le rôle de GlitchTip.
        SENTRY_DSN: 'http://cle@127.0.0.1:3190/1',
      },
      reuseExistingServer: !isCI,
      // Le premier démarrage peut être lent sur une machine chargée.
      timeout: 120_000,
    },
  ],
  projects: [
    // Ordinateur : tous les parcours.
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    // Petit téléphone de 320 pixels de large (le minimum de WCAG 1.4.10, « Redistribution ») :
    // vérifications d'accessibilité et absence de défilement horizontal.
    {
      name: 'mobile-320',
      use: { ...devices['Pixel 7'], viewport: { width: 320, height: 720 } },
      testMatch: /(accessibilite|mobile)\.spec\.ts/,
    },
  ],
});
