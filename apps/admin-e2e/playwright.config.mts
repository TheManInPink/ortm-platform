// Tests de bout en bout du back-office avec Playwright, en deux projets :
// - « socle » : l'application branchée sur une fausse API (tools/fake-api.mjs), pour les
//   vérifications qui ne demandent pas de base (en-têtes, panne de l'API, indexation) ;
// - « parcours » : l'application branchée sur la vraie API et PostgreSQL (tools/e2e-api.mjs),
//   pour le circuit complet journaliste → éditeur → administrateur.
// Les ports sont propres aux tests, pour ne pas gêner un « pnpm dev:admin » déjà lancé.

// Outils de configuration et appareils prédéfinis.
import { defineConfig, devices } from '@playwright/test';
// Réglages Nx : dossiers de sortie et rapport HTML.
import { nxE2EPreset } from '@nx/playwright/preset';
// Construction de chemins.
import { join } from 'node:path';

// En CI, on recommence une fois un test qui échoue, et on ne réutilise aucun serveur.
const isCI = Boolean(process.env['CI']);
// Racine du dépôt et dossier de l'application.
const root = join(import.meta.dirname, '..', '..');
const adminDir = join(root, 'apps', 'admin');

// Socle : application et fausse API.
const socleURL = 'http://127.0.0.1:3101';
const fakeApiUrl = 'http://127.0.0.1:3191';
// Parcours : application et vraie API.
const parcoursURL = 'http://127.0.0.1:3102';
const realApiUrl = 'http://127.0.0.1:3192';
// Secret partagé entre le BFF et l'API du parcours (valeur de test, sans importance).
const bffSecret = 'secret-partage-du-parcours-e2e-0123456789';

// Valeurs lues par les tests. Les processus de Playwright héritent de ces variables.
process.env['FAKE_API_URL'] = fakeApiUrl;
// Vraie API du parcours, pour vérifier ce que le site public en reçoit.
process.env['REAL_API_URL'] = realApiUrl;
// Mot de passe des comptes du parcours, créés par packages/database/prisma/seed-e2e.ts.
process.env['E2E_PASSWORD'] = 'Une phrase de passe du parcours 2026';

// On exporte la configuration.
export default defineConfig({
  // Réglages Nx, avec les tests dans src.
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  // Les tests changent l'état des API : ils passent l'un après l'autre.
  fullyParallel: false,
  workers: 1,
  // Une seconde chance en CI seulement.
  retries: isCI ? 1 : 0,
  use: {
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
      // Application compilée par la cible Nx « build », branchée sur la fausse API.
      command: 'pnpm exec next start --port 3101 --hostname 127.0.0.1',
      cwd: adminDir,
      url: `${socleURL}/connexion`,
      // La fausse API joue aussi le rôle de GlitchTip.
      env: {
        NODE_ENV: 'production',
        API_URL: fakeApiUrl,
        SENTRY_DSN: 'http://cle@127.0.0.1:3191/1',
      },
      reuseExistingServer: !isCI,
      // Le premier démarrage peut être lent sur une machine chargée.
      timeout: 120_000,
    },
    {
      // Vraie API compilée, sur une base de test remise à zéro.
      command: 'node tools/e2e-api.mjs',
      cwd: root,
      url: `${realApiUrl}/api/v1/health/ready`,
      env: { E2E_API_PORT: '3192', BFF_SHARED_SECRET: bffSecret },
      reuseExistingServer: !isCI,
      // Migrations et peuplement avant le démarrage.
      timeout: 180_000,
    },
    {
      // Même application compilée, branchée sur la vraie API.
      command: 'pnpm exec next start --port 3102 --hostname 127.0.0.1',
      cwd: adminDir,
      url: `${parcoursURL}/connexion`,
      env: { NODE_ENV: 'production', API_URL: realApiUrl, BFF_SHARED_SECRET: bffSecret },
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
  // Chromium sur ordinateur. Chaque projet vise son application.
  projects: [
    {
      name: 'socle',
      testMatch: /socle\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: socleURL },
    },
    {
      name: 'parcours',
      testMatch: /(parcours|regie|institution)\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], baseURL: parcoursURL },
    },
  ],
});
