// Prépare la base de test : migrations puis données de référence.

// Exécution de commandes.
import { execSync } from 'node:child_process';
// Présence du fichier .env.
import { existsSync } from 'node:fs';
// Chemins absolus.
import { resolve } from 'node:path';

// Racine du dépôt.
const ROOT = resolve(import.meta.dirname, '../../..');

// Renvoie l'adresse de la base de test après vérification.
export function testDatabaseUrl(): string {
  // Charge .env en local ; en CI les variables existent déjà.
  if (!process.env['TEST_DATABASE_URL'] && existsSync(resolve(ROOT, '.env')))
    process.loadEnvFile(resolve(ROOT, '.env'));
  // Adresse.
  const url = process.env['TEST_DATABASE_URL'];
  // Garde-fou : les tests VIDENT la base, elle doit donc se terminer par « _test ».
  if (!url || !new URL(url).pathname.endsWith('_test'))
    throw new Error('TEST_DATABASE_URL doit désigner une base dont le nom finit par « _test »');
  // Adresse sûre.
  return url;
}

// Exécuté une fois avant tous les tests.
export default function setup(): void {
  // Variables transmises à la CLI Prisma.
  const env = {
    ...process.env,
    PRISMA_DATABASE_URL: testDatabaseUrl(),
    SEED_ADMIN_EMAIL: 'root@ortm.test',
    SEED_ADMIN_USERNAME: 'root',
    SEED_ADMIN_PASSWORD: 'Phrase-Initiale-Root-2026',
  };
  // Dossier du paquet de base de données.
  const cwd = resolve(ROOT, 'packages/database');
  // Migrations, comme en production.
  execSync('pnpm exec prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  // Données de référence.
  execSync('pnpm exec tsx prisma/seed.ts', { cwd, env, stdio: 'pipe' });
}
