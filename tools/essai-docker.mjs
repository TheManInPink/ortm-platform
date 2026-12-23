// Outils communs aux deux essais d'exploitation (sauvegarde-essai.mjs et supervision-essai.mjs).
// Chaque essai travaille dans des conteneurs jetables, sur son propre réseau Docker : ni la base
// de développement, ni les conteneurs de docker-compose ne sont touchés.

// Commandes extérieures (Docker, Prisma).
import { execFileSync, execSync, spawnSync } from 'node:child_process';
// Mots de passe aléatoires.
import { randomBytes } from 'node:crypto';
// Chemins.
import { join, resolve } from 'node:path';

// Racine du dépôt.
export const root = resolve(import.meta.dirname, '..');
// Image de la base, la même que dans docker-compose.yml.
const POSTGRES = 'postgres:18-alpine';
// Sorties volumineuses acceptées (journaux).
const maxBuffer = 64 * 1024 * 1024;

// Lance Docker et renvoie sa sortie. Les secrets passent par « env », jamais par les arguments :
// ceux-ci sont visibles dans la liste des processus.
export function docker(args, env = {}) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer,
  }).trim();
}

// Lance Docker et renvoie le résultat complet, même en cas d'échec.
export function tryDocker(args, env = {}) {
  return spawnSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer,
  });
}

// Lance une commande du dépôt sans afficher sa sortie, sauf si elle échoue.
function command(line, options) {
  try {
    execSync(line, { encoding: 'utf8', stdio: 'pipe', maxBuffer, ...options });
  } catch (error) {
    throw new Error(`« ${line} » a échoué :\n${error.stdout}${error.stderr}`, { cause: error });
  }
}

// Options « --env NOM » pour chaque variable : Docker prend la valeur dans l'environnement.
export const envFlags = (variables) => Object.keys(variables).flatMap((name) => ['--env', name]);

// Durée d'une action, en secondes.
export async function timed(action) {
  const start = performance.now();
  const result = await action();
  return { result, seconds: (performance.now() - start) / 1000 };
}

// Durée affichée à la française.
export const seconds = (value) => `${value.toFixed(1).replace('.', ',')} s`;

// Attend qu'une condition soit vraie, avec une limite de temps.
export async function waitFor(what, condition, { timeout = 60, every = 0.5 } = {}) {
  const limit = performance.now() + timeout * 1000;
  while (performance.now() < limit) {
    const value = await condition();
    if (value) return value;
    await new Promise((done) => setTimeout(done, every * 1000));
  }
  throw new Error(`${what} : rien après ${timeout} s`);
}

// Prépare un essai : réseau, nom des conteneurs, et nettoyage.
export function createTrial(name) {
  // Mot de passe de la base, valable le temps de l'essai.
  const password = randomBytes(18).toString('hex');
  // Efface tout ce que l'essai a créé (l'étiquette évite de toucher à autre chose).
  const cleanup = () => {
    const ids = docker(['ps', '--all', '--quiet', '--filter', `label=ortm.essai=${name}`]);
    if (ids) tryDocker(['rm', '--force', '--volumes', ...ids.split('\n')]);
    tryDocker(['network', 'rm', name]);
  };
  // Un essai précédent coupé net a pu laisser des conteneurs.
  cleanup();
  docker(['network', 'create', name]);

  // Démarre un conteneur en arrière-plan, joignable par les autres sous son nom court.
  const run = (short, image, { env = {}, flags = [], command = [] } = {}) => {
    docker(
      [
        ...['run', '--detach', '--name', `${name}-${short}`, '--label', `ortm.essai=${name}`],
        ...['--network', name, '--network-alias', short],
        ...envFlags(env),
        ...flags,
        image,
        ...command,
      ],
      env,
    );
    return `${name}-${short}`;
  };

  // Adresse d'un port publié : Docker choisit un port libre, ouvert seulement sur cette machine.
  const address = (short, port) =>
    docker(['port', `${name}-${short}`, String(port)])
      .split('\n')[0]
      .trim();

  // Démarre un PostgreSQL vide et attend qu'il réponde. Au premier démarrage, l'image lance un
  // serveur provisoire, puis le vrai : seul le second écoute sur le réseau, d'où « -h 127.0.0.1 ».
  const startPostgres = async (short, flags = []) => {
    const container = run(short, POSTGRES, {
      env: { POSTGRES_USER: 'ortm', POSTGRES_DB: 'ortm', POSTGRES_PASSWORD: password },
      flags,
    });
    const probe = ['pg_isready', '-h', '127.0.0.1', '-U', 'ortm', '-d', 'ortm'];
    // Deux minutes au maximum : le disque d'un poste chargé peut être lent.
    await waitFor(short, () => tryDocker(['exec', container, ...probe]).status === 0, {
      timeout: 120,
    });
  };

  // Lance une commande SQL dans un conteneur PostgreSQL.
  const sql = (short, query) =>
    docker([
      ...['exec', `${name}-${short}`, 'psql', '-U', 'ortm', '-d', 'ortm'],
      ...['--no-align', '--tuples-only', '--set', 'ON_ERROR_STOP=1', '--command', query],
    ]);

  // Applique les vraies migrations et les données de référence à une base publiée.
  const migrate = (short) => {
    const cwd = join(root, 'packages', 'database');
    // Client Prisma et bibliothèques dont le peuplement a besoin : dans un dépôt fraîchement cloné,
    // rien n'est encore compilé. Ensuite, Nx reprend le résultat de son cache.
    command('pnpm exec nx run database:build', { cwd: root });
    const options = {
      cwd,
      env: {
        ...process.env,
        PRISMA_DATABASE_URL: `postgresql://ortm:${password}@${address(short, 5432)}/ortm`,
        SEED_ADMIN_EMAIL: 'root@ortm.test',
        SEED_ADMIN_USERNAME: 'root',
        SEED_ADMIN_PASSWORD: 'Phrase-Initiale-Root-2026',
      },
    };
    command('pnpm exec prisma migrate deploy', options);
    command('pnpm exec tsx prisma/seed.ts', options);
  };

  // Adresse d'une base vue par les autres conteneurs.
  const databaseUrl = (short) => `postgresql://ortm:${password}@${short}:5432/ortm`;

  return { name, run, address, startPostgres, sql, migrate, databaseUrl, cleanup };
}
