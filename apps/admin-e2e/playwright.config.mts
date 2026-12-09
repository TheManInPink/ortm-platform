// Tests de bout en bout du back-office avec Playwright.
// Playwright démarre deux serveurs : la fausse API (tools/fake-api.mjs) et l'application
// compilée, branchée sur cette fausse API. Les ports sont propres aux tests, pour ne pas
// gêner un « pnpm dev:admin » déjà lancé.

// Outils de configuration et appareils prédéfinis.
import { defineConfig, devices } from '@playwright/test';
// Réglages Nx : dossiers de sortie et rapport HTML.
import { nxE2EPreset } from '@nx/playwright/preset';
// Construction de chemins.
import { join } from 'node:path';

// En CI, on recommence une fois un test qui échoue, et on ne réutilise aucun serveur.
const isCI = Boolean(process.env['CI']);
// Adresse de l'application pendant les tests.
const baseURL = 'http://127.0.0.1:3101';
// Adresse de la fausse API. Elle passe aux tests par une variable d'environnement, que les
// processus de Playwright héritent (voir src/support/fake-api.ts).
const fakeApiUrl = 'http://127.0.0.1:3191';
process.env['FAKE_API_URL'] = fakeApiUrl;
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
      env: { FAKE_API_PORT: '3191' },
      reuseExistingServer: !isCI,
    },
    {
      // Application compilée par la cible Nx « build » (voir dependsOn dans package.json).
      command: 'pnpm exec next start --port 3101 --hostname 127.0.0.1',
      cwd: join(root, 'apps', 'admin'),
      url: baseURL,
      // Mode production, et adresse de la fausse API pour le serveur Next.js.
      env: { NODE_ENV: 'production', API_URL: fakeApiUrl },
      reuseExistingServer: !isCI,
      // Le premier démarrage peut être lent sur une machine chargée.
      timeout: 120_000,
    },
  ],
  // Un seul navigateur pour l'instant. Les écrans mobiles viendront avec le portail (étape 4).
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
