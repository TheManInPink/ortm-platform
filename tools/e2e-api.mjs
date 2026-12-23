// Vraie API pour le parcours Playwright du back-office (apps/admin-e2e).
// Le script prépare une base de test à part (migrations, données de référence, comptes du
// parcours), puis démarre l'API compilée (apps/api/dist). Playwright le lance et l'arrête.
// Lancement : E2E_PASSWORD=... BFF_SHARED_SECRET=... node tools/e2e-api.mjs
// Avec « --donnees », le script remet seulement les données du parcours à zéro, sans démarrer
// l'API : le test le fait avant le parcours, pour qu'un nouvel essai reparte d'un état propre.

// Exécution de commandes et de processus.
import { execSync, spawn } from 'node:child_process';
// Fichiers.
import { existsSync, rmSync } from 'node:fs';
// Chemins absolus.
import { resolve } from 'node:path';

// Racine du dépôt.
const root = resolve(import.meta.dirname, '..');
// En local, l'adresse de la base de test est dans .env ; en CI, elle est déjà définie.
if (!process.env.TEST_DATABASE_URL && existsSync(resolve(root, '.env')))
  process.loadEnvFile(resolve(root, '.env'));

// Données seulement, ou préparation complète puis démarrage de l'API.
const dataOnly = process.argv.includes('--donnees');
// Valeurs fournies par la configuration Playwright.
const { TEST_DATABASE_URL, E2E_PASSWORD, BFF_SHARED_SECRET } = process.env;
if (!TEST_DATABASE_URL || !E2E_PASSWORD || (!dataOnly && !BFF_SHARED_SECRET))
  throw new Error('TEST_DATABASE_URL, E2E_PASSWORD et BFF_SHARED_SECRET sont requis');
// Port de l'API.
const port = process.env.E2E_API_PORT ?? '3192';

// Base à part, sur le même serveur que la base de test : les tests de l'API (apps/api) peuvent
// tourner en même temps sur la leur. Prisma la crée si elle n'existe pas.
const database = new URL(TEST_DATABASE_URL);
database.pathname = '/ortm_admin_e2e_test';

// Variables des commandes Prisma.
const prismaEnv = {
  ...process.env,
  PRISMA_DATABASE_URL: database.toString(),
  // Super-Admin initial exigé par prisma/seed.ts (il ne sert pas dans le parcours).
  SEED_ADMIN_EMAIL: 'root@ortm.test',
  SEED_ADMIN_USERNAME: 'root',
  SEED_ADMIN_PASSWORD: 'Phrase-Initiale-Root-2026',
};
// Dossier du paquet de base de données.
const cwd = resolve(root, 'packages/database');
// Préparation complète au démarrage.
if (!dataOnly) {
  // Migrations, comme en production.
  execSync('pnpm exec prisma migrate deploy', { cwd, env: prismaEnv, stdio: 'inherit' });
  // Rôles, permissions et référentiels (catégories, régions).
  execSync('pnpm exec tsx prisma/seed.ts', { cwd, env: prismaEnv, stdio: 'inherit' });
}
// Contenus vidés et comptes du parcours.
execSync('pnpm exec tsx prisma/seed-e2e.ts', { cwd, env: prismaEnv, stdio: 'inherit' });

// Fichiers téléversés lors d'un passage précédent.
const storage = resolve(root, '.local/storage-e2e-admin');
rmSync(storage, { recursive: true, force: true });
// Données remises à zéro : c'est tout ce qui était demandé.
if (dataOnly) process.exit(0);

// Démarrage de l'API compilée, avec une configuration complète et explicite. On garde
// l'environnement (PATH...), puis on impose chaque réglage utile au parcours.
const api = spawn(process.execPath, ['apps/api/dist/main.js'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    APP_ENV: 'test',
    LOG_LEVEL: 'warn',
    PORT: port,
    PUBLIC_API_URL: `http://127.0.0.1:${port}`,
    DATABASE_URL: database.toString(),
    DATABASE_POOL_SIZE: '5',
    // Secrets factices : base jetable, rien de réel.
    JWT_SECRET: 'secret-du-parcours-e2e-sans-aucune-valeur-0123456789',
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
    // Le BFF transmet l'adresse du visiteur avec ce secret.
    BFF_SHARED_SECRET,
    // Comme en ligne : double authentification exigée des administrateurs.
    MFA_REQUIRED: 'true',
    // Toutes les connexions viennent de la même machine : pas de limite de débit.
    RATE_LIMIT_ENABLED: 'false',
    // Aucune tâche planifiée, aucun courriel réel, aucun direct réel.
    JOBS_ENABLED: 'false',
    MAIL_DRIVER: 'memory',
    LIVE_PROVIDER: 'fake',
    // Images sur le disque local, dans un dossier propre au parcours.
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_DIR: storage,
    // File de tâches active, sans antivirus (ClamAV n'est pas lancé pour le parcours).
    QUEUE_WORKERS_ENABLED: 'true',
    ANTIVIRUS_DRIVER: 'off',
    // Explorateurs fermés.
    SWAGGER_ENABLED: 'false',
    GRAPHQL_INTROSPECTION: 'false',
  },
});

// Arrêt demandé par Playwright : on le transmet à l'API.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => api.kill(signal));
// L'API s'arrête : le script aussi, avec le même code.
api.on('exit', (code) => process.exit(code ?? 0));
