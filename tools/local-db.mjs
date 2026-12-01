// Démarre/arrête une instance PostgreSQL PRIVÉE au projet (port 5433), sans Docker.
// Elle n'entre pas en conflit avec un PostgreSQL déjà installé sur le port 5432.
// Utilisation : node tools/local-db.mjs start | stop | status

// Exécution de commandes externes (initdb, pg_ctl, createdb).
import { spawnSync } from 'node:child_process';
// Accès au système de fichiers.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
// Construction de chemins portables Windows/Linux/macOS.
import { join, resolve } from 'node:path';

// Racine du dépôt.
const root = resolve(import.meta.dirname, '..');
// Dossier local ignoré par Git.
const localDir = join(root, '.local');
// Dossier des données PostgreSQL du projet.
const dataDir = join(localDir, 'pgdata');
// Journal du serveur PostgreSQL.
const logFile = join(localDir, 'postgres.log');
// Extension des exécutables selon le système.
const exe = process.platform === 'win32' ? '.exe' : '';

// Charge les variables du fichier .env (mot de passe de la base).
if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
// Sans .env, il est impossible de connaître le mot de passe à utiliser.
if (!process.env.DATABASE_URL) {
  // Message explicite.
  console.error('DATABASE_URL absente : lancez d’abord « pnpm env:setup ».');
  // Code d'erreur.
  process.exit(1);
}
// Décompose la chaîne de connexion.
const url = new URL(process.env.DATABASE_URL);
// Port choisi (5433 par défaut).
const port = url.port || '5433';
// Utilisateur PostgreSQL.
const user = decodeURIComponent(url.username);
// Mot de passe PostgreSQL.
const password = decodeURIComponent(url.password);

// Recherche le dossier « bin » de PostgreSQL le plus récent.
function findBin() {
  // Priorité à une variable explicite.
  if (process.env.PG_BIN) return process.env.PG_BIN;
  // Emplacements habituels par système.
  const bases = ['C:/Program Files/PostgreSQL', '/usr/lib/postgresql', '/opt/homebrew/opt'];
  // Parcourt chaque emplacement.
  for (const base of bases) {
    // Ignore les emplacements inexistants.
    if (!existsSync(base)) continue;
    // Liste les versions, de la plus récente à la plus ancienne.
    const versions = readdirSync(base).sort((a, b) =>
      b.localeCompare(a, undefined, { numeric: true }),
    );
    // Retient la première version contenant initdb.
    for (const version of versions) {
      // Chemin candidat.
      const candidate = join(base, version, 'bin');
      // Vérifie la présence de l'outil d'initialisation.
      if (existsSync(join(candidate, `initdb${exe}`))) return candidate;
    }
  }
  // Aucun PostgreSQL trouvé : on conseille Docker.
  console.error('PostgreSQL introuvable : définissez PG_BIN ou utilisez « docker compose up -d ».');
  // Code d'erreur.
  return process.exit(1);
}

// Dossier des exécutables PostgreSQL.
const bin = findBin();
// Lance un outil PostgreSQL et renvoie son résultat.
const run = (tool, args, options = {}) =>
  spawnSync(join(bin, `${tool}${exe}`), args, {
    // Encodage texte des sorties.
    encoding: 'utf8',
    // Le mot de passe passe par l'environnement, jamais par la ligne de commande.
    env: { ...process.env, PGPASSWORD: password },
    // Options propres à l'appel.
    ...options,
  });
// Indique si le serveur du projet tourne déjà.
const isRunning = () => run('pg_ctl', ['status', '-D', dataDir]).status === 0;

// Initialise le dossier de données la première fois.
function init() {
  // Rien à faire si la base existe.
  if (existsSync(join(dataDir, 'PG_VERSION'))) return;
  // Crée le dossier local.
  mkdirSync(localDir, { recursive: true });
  // Fichier temporaire contenant le mot de passe initial.
  const pwFile = join(localDir, '.pgpw');
  // Écriture restreinte au propriétaire.
  writeFileSync(pwFile, password, { mode: 0o600 });
  // Création du cluster : UTF-8, collation française ICU, authentification SCRAM.
  const result = run('initdb', [
    // Dossier de données.
    '-D',
    dataDir,
    // Super-utilisateur de cette instance privée.
    '-U',
    user,
    // Mot de passe lu depuis le fichier temporaire.
    `--pwfile=${pwFile}`,
    // Authentification chiffrée pour toutes les connexions.
    '--auth=scram-sha-256',
    // Encodage universel.
    '--encoding=UTF8',
    // Tri alphabétique français.
    '--locale-provider=icu',
    '--icu-locale=fr-FR',
    // Messages neutres.
    '--locale=C',
  ]);
  // Suppression immédiate du mot de passe temporaire.
  rmSync(pwFile, { force: true });
  // Arrêt en cas d'échec.
  if (result.status !== 0) {
    // Affiche l'erreur de l'outil.
    console.error(result.stdout, result.stderr);
    // Code d'erreur.
    process.exit(1);
  }
  // Confirmation.
  console.log('Instance PostgreSQL du projet initialisée.');
}

// Démarre le serveur puis crée les bases manquantes.
function start() {
  // Initialisation éventuelle.
  init();
  // Démarrage si nécessaire.
  if (!isRunning()) {
    // Démarre en arrière-plan, uniquement sur l'interface locale.
    const result = run(
      'pg_ctl',
      [
        'start',
        '-w',
        '-D',
        dataDir,
        '-l',
        logFile,
        '-o',
        `-p ${port} -c listen_addresses=127.0.0.1`,
      ],
      // Les sorties sont ignorées pour ne pas bloquer le terminal sous Windows.
      { stdio: 'ignore' },
    );
    // Échec : renvoyer vers le journal.
    if (result.status !== 0) {
      // Message d'aide.
      console.error(`Échec du démarrage, consultez ${logFile}`);
      // Code d'erreur.
      process.exit(1);
    }
  }
  // Crée les bases de développement et de test.
  for (const database of ['ortm_dev', 'ortm_test']) {
    // L'erreur « existe déjà » est volontairement ignorée.
    run('createdb', ['-w', '-h', '127.0.0.1', '-p', port, '-U', user, database]);
  }
  // Confirmation.
  console.log(`PostgreSQL du projet actif sur 127.0.0.1:${port} (ortm_dev, ortm_test).`);
}

// Arrête proprement le serveur.
function stop() {
  // Rien à arrêter.
  if (!isRunning()) return console.log('PostgreSQL du projet est déjà arrêté.');
  // Arrêt rapide mais propre.
  run('pg_ctl', ['stop', '-D', dataDir, '-m', 'fast'], { stdio: 'ignore' });
  // Confirmation.
  return console.log('PostgreSQL du projet arrêté.');
}

// Commande demandée.
const command = process.argv[2];
// Démarrage.
if (command === 'start') start();
// Arrêt.
else if (command === 'stop') stop();
// État.
else if (command === 'status') console.log(isRunning() ? `Actif sur le port ${port}` : 'Arrêté');
// Aide.
else console.log('Utilisation : node tools/local-db.mjs start | stop | status');
