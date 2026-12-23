// Essai complet de la sauvegarde et de la restauration, chronométré. Tout se passe dans des
// conteneurs jetables, sur leur propre réseau : la base de développement n'est pas touchée.
//   1. une base est créée avec les vraies migrations, puis remplie ;
//   2. l'image de sauvegarde l'extrait, la chiffre et l'envoie dans un stockage S3 (Garage) ;
//   3. un PostgreSQL neuf est démarré, et la sauvegarde y est restaurée ;
//   4. chaque table est comparée, ligne par ligne, avec l'original ;
//   5. on vérifie aussi les refus : mauvaise clé, base déjà remplie, base injoignable.
// Utilisation : pnpm sauvegarde:essai [--articles 20000]
// Le résultat est à recopier dans docs/runbooks/sauvegarde-restauration.md. La CI le lance aussi.

// Clés aléatoires du stockage d'essai.
import { randomBytes } from 'node:crypto';
// Dossier temporaire des clés de déchiffrement.
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Options de la ligne de commande.
import { parseArgs } from 'node:util';
// Outils communs aux essais.
import { createTrial, docker, envFlags, root, seconds, timed, tryDocker } from './essai-docker.mjs';

// Nombre d'articles créés : de quoi mesurer une base d'une taille crédible.
const { values: options } = parseArgs({
  options: { articles: { type: 'string', default: '20000' } },
});
const articles = Number(options.articles);
if (!Number.isInteger(articles) || articles < 1) throw new Error('--articles attend un nombre');

// Images : le stockage de docker-compose.yml, et l'image de sauvegarde construite ici.
const GARAGE = 'dxflrs/garage:v2.6.0';
const IMAGE = 'ortm-sauvegarde-essai';
// Clé d'accès du stockage, au format de Garage.
const s3Key = `GK${randomBytes(12).toString('hex')}`;
const s3Secret = randomBytes(32).toString('hex');
// Conteneurs et réseau de l'essai.
const trial = createTrial('ortm-essai-sauvegarde');

// Empreinte de chaque table : nombre de lignes, et résumé de leur contenu.
function fingerprints(database) {
  const tables = trial
    .sql(
      database,
      `SELECT format('%I.%I', schemaname, tablename) FROM pg_tables
      WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`,
    )
    .split('\n');
  // Une seule requête pour toutes les tables. Le résumé additionne l'empreinte de chaque ligne :
  // il ne dépend pas de leur ordre.
  const query = tables
    .map(
      (table) =>
        `SELECT '${table}', count(*), coalesce(sum(hashtextextended(t::text, 0)), 0) FROM ${table} t`,
    )
    .join(' UNION ALL ');
  return trial.sql(database, `${query} ORDER BY 1`);
}

// Dossier de la clé privée. Les droits sont larges parce que le conteneur utilise un autre
// compte ; cette clé ne sert qu'à l'essai et disparaît avec lui.
const keys = mkdtempSync(join(tmpdir(), `${trial.name}-`));
chmodSync(keys, 0o755);

// Variables des conteneurs de sauvegarde (transmises par l'environnement, pas en clair).
const env = {
  BACKUP_DATABASE_URL: trial.databaseUrl('source'),
  RESTORE_DATABASE_URL: trial.databaseUrl('cible'),
  BACKUP_S3_ENDPOINT: 'http://coffre:3900',
  BACKUP_S3_REGION: 'garage',
  BACKUP_S3_BUCKET: 'sauvegardes',
  BACKUP_S3_ACCESS_KEY_ID: s3Key,
  BACKUP_S3_SECRET_ACCESS_KEY: s3Secret,
  BACKUP_AGE_IDENTITY_FILE: '/cle/prive.txt',
};

// Lance une commande dans l'image de sauvegarde.
function backup(command, overrides = {}) {
  const variables = { ...env, ...overrides };
  return tryDocker(
    [
      ...['run', '--rm', '--network', trial.name, '--volume', `${keys}:/cle:ro`],
      ...envFlags(variables),
      IMAGE,
      ...command,
    ],
    variables,
  );
}

// Exige qu'une commande réussisse, et affiche son journal.
function mustSucceed(result, what) {
  process.stdout.write(result.stdout);
  if (result.status !== 0) throw new Error(`${what} a échoué :\n${result.stderr}`);
}

// Exige qu'une commande échoue, avec la bonne raison.
function mustFail(result, reason, what) {
  const output = `${result.stdout}${result.stderr}`;
  if (result.status === 0 || !reason.test(output))
    throw new Error(`${what} : un refus était attendu, reçu (code ${result.status}) :\n${output}`);
  console.log(`   refus attendu : ${what}`);
}

try {
  // Image, réseau et stockage S3 séparé (un seul nœud, compartiment et clé créés au démarrage).
  console.log('1. Préparation : image, stockage S3 et base remplie');
  docker(['build', '--quiet', '--tag', IMAGE, join(root, 'tools', 'sauvegarde')]);
  trial.run('coffre', GARAGE, {
    env: {
      GARAGE_RPC_SECRET: randomBytes(32).toString('hex'),
      GARAGE_DEFAULT_BUCKET: env.BACKUP_S3_BUCKET,
      GARAGE_DEFAULT_ACCESS_KEY: s3Key,
      GARAGE_DEFAULT_SECRET_KEY: s3Secret,
    },
    flags: ['--volume', `${join(root, 'tools', 'garage', 'garage.toml')}:/etc/garage.toml:ro`],
    command: ['/garage', 'server', '--single-node', '--default-bucket'],
  });
  // Clés de chiffrement : la publique sert à sauvegarder, la privée seulement à restaurer.
  const identity = docker(['run', '--rm', IMAGE, 'age-keygen']);
  env.BACKUP_AGE_RECIPIENT = /public key: (age1\w+)/.exec(identity)?.[1];
  writeFileSync(join(keys, 'prive.txt'), `${identity}\n`, { mode: 0o644 });
  // Une autre clé, pour vérifier qu'elle n'ouvre rien.
  const wrong = docker(['run', '--rm', IMAGE, 'age-keygen']);
  writeFileSync(join(keys, 'autre.txt'), `${wrong}\n`, { mode: 0o644 });

  // Base de départ, avec les vraies migrations et les données de référence.
  await trial.startPostgres('source', ['--publish', '127.0.0.1::5432']);
  trial.migrate('source');
  // Du volume : des articles, une version de chacun, et dix entrées d'audit par article.
  trial.sql(
    'source',
    `WITH auteur AS (SELECT id FROM users LIMIT 1), nouveaux AS (
       INSERT INTO articles (id, slug, title, excerpt, body, author_id, updated_at)
       SELECT gen_random_uuid(), 'essai-' || n, 'Article d’essai numéro ' || n,
              'Résumé de l’article ' || n,
              (SELECT string_agg('<p>Paragraphe ' || p || ' : ' || md5(n || '-' || p) ||
                 ' le Conseil des ministres s’est réuni au palais de Koulouba.</p>', '')
                 FROM generate_series(1, 25) p),
              auteur.id, now()
         FROM generate_series(1, ${articles}) n, auteur
       RETURNING id, title, excerpt, body, author_id)
     INSERT INTO article_revisions (id, article_id, version, title, excerpt, body, editor_id)
     SELECT gen_random_uuid(), id, 1, title, excerpt, body, author_id FROM nouveaux`,
  );
  trial.sql(
    'source',
    `INSERT INTO audit_logs (action, entity_type, entity_id, request_id)
     SELECT 'article.modifier', 'article', md5(n::text), md5('r' || n)
       FROM generate_series(1, ${articles * 10}) n`,
  );
  const size = trial.sql('source', `SELECT pg_size_pretty(pg_database_size('ortm'))`);
  const before = fingerprints('source');
  console.log(`   base de départ : ${size}, ${before.split('\n').length} tables`);

  // Sauvegarde.
  console.log('2. Sauvegarde');
  const saved = await timed(() => backup(['sauvegarder']));
  mustSucceed(saved.result, 'La sauvegarde');
  const bytes = Number(/réussie : \S+, (\d+) octets/.exec(saved.result.stdout)?.[1]);
  // Ce qui est rangé dans le stockage est bien chiffré.
  const head = backup([
    'sh',
    '-c',
    '. /usr/local/lib/sauvegarde-commun.sh; preparer_coffre; rclone cat --head 21 "$coffre"',
  ]);
  if (head.stdout !== 'age-encryption.org/v1')
    throw new Error(`Le fichier envoyé n'est pas chiffré : ${head.stdout}${head.stderr}`);
  console.log('   fichier chiffré dans le stockage : oui');

  // Restauration, chronométrée depuis zéro : c'est le temps de remise en service de la base.
  console.log('3. Restauration dans un PostgreSQL neuf');
  const started = await timed(() => trial.startPostgres('cible'));
  // Mauvaise clé, avant la vraie restauration.
  mustFail(
    backup(['restaurer'], { BACKUP_AGE_IDENTITY_FILE: '/cle/autre.txt' }),
    /no identity matched/,
    'une autre clé ne déchiffre rien',
  );
  const restored = await timed(() => backup(['restaurer']));
  mustSucceed(restored.result, 'La restauration');

  // Comparaison.
  console.log('4. Comparaison des tables');
  const compared = await timed(() => fingerprints('cible'));
  if (compared.result !== before) throw new Error('Les données restaurées sont différentes');
  const rows = before.split('\n').reduce((sum, line) => sum + Number(line.split('|')[1]), 0);
  console.log(`   ${rows} lignes identiques`);

  // Autres refus.
  console.log('5. Refus');
  mustFail(backup(['restaurer']), /restauration refusée/, 'base de destination déjà remplie');
  mustFail(
    backup(['sauvegarder'], {
      BACKUP_DATABASE_URL: 'postgresql://ortm:faux@source:5432/ortm',
    }),
    /Sauvegarde ÉCHOUÉE/,
    'mauvais mot de passe de la base',
  );
  const files = backup([
    'sh',
    '-c',
    '. /usr/local/lib/sauvegarde-commun.sh; preparer_coffre; rclone lsf -R --files-only "$coffre"',
  ]);
  if (files.stdout.trim().split('\n').length !== 1)
    throw new Error('Une sauvegarde en échec a quand même laissé un fichier dans le stockage');
  console.log('   la sauvegarde en échec n’a rien envoyé');

  // Résultat, prêt pour le runbook.
  const total = started.seconds + restored.seconds + compared.seconds;
  const megabytes = `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  console.log(`
Essai réussi le ${new Date().toISOString().slice(0, 10)}
  base de départ          ${size}, ${rows} lignes
  sauvegarde chiffrée     ${megabytes}
  sauvegarder             ${seconds(saved.seconds)}
  démarrer PostgreSQL     ${seconds(started.seconds)}
  restaurer               ${seconds(restored.seconds)}
  vérifier                ${seconds(compared.seconds)}
  remise en service       ${seconds(total)} (démarrer + restaurer + vérifier)`);
} finally {
  // Rien ne reste, même en cas d'échec.
  trial.cleanup();
  rmSync(keys, { recursive: true, force: true });
}
