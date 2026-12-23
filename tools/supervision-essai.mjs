// Essai des alertes, avec de vraies pannes, chronométré. Tout se passe dans des conteneurs
// jetables, sur leur propre réseau.
//   1. la vraie API, le vrai site et une base migrée sont démarrés, avec Uptime Kuma ;
//   2. « pnpm supervision:init » est appliqué, avec les réglages de production ;
//   3. on coupe la base et le site : deux courriels « EN PANNE » doivent arriver ;
//   4. on les rallume : deux courriels « rétabli » doivent arriver ;
//   5. une sauvegarde échoue : un troisième courriel d'alerte doit arriver.
// Les courriels arrivent dans Mailpit, une boîte de test : aucun ne sort de la machine.
// Utilisation : pnpm supervision:essai [--api image] [--web image]
// Les images par défaut sont celles de « pnpm docker:fronts ».

// Secrets aléatoires.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
// Outils communs aux essais.
import {
  createTrial,
  docker,
  envFlags,
  root,
  seconds,
  tryDocker,
  waitFor,
} from './essai-docker.mjs';
// Réglage d'Uptime Kuma, le même qu'en vrai.
import { configureKuma } from './supervision-init.mjs';

// Images à essayer.
const { values: images } = parseArgs({
  options: {
    api: { type: 'string', default: 'ortm-platform-api' },
    web: { type: 'string', default: 'ortm-platform-web' },
  },
});
// Images de docker-compose.yml.
const KUMA = 'louislam/uptime-kuma:2.5.13-slim';
const MAILPIT = 'axllent/mailpit:v1.35.1';
const BACKUP = 'ortm-sauvegarde-essai';
// Valeurs aléatoires, valables le temps de l'essai.
const secret = () => randomBytes(32).toString('base64');
const password = `Essai-${randomBytes(12).toString('hex')}`;
const backupToken = randomBytes(16).toString('hex');

// Conteneurs et réseau de l'essai.
const trial = createTrial('ortm-essai-supervision');
// Port publié sur cette machine seulement.
const published = (port) => ['--publish', `127.0.0.1::${port}`];
// Réponse correcte d'une adresse, sans erreur si elle ne répond pas encore.
const answers = (url) =>
  fetch(url, { signal: AbortSignal.timeout(5000) }).then(
    (response) => response.ok,
    () => false,
  );

try {
  console.log('1. Démarrage : base, API, site, Uptime Kuma et boîte de test');
  docker(['build', '--quiet', '--tag', BACKUP, join(root, 'tools', 'sauvegarde')]);
  trial.run('mailpit', MAILPIT, { flags: published(8025) });
  trial.run('kuma', KUMA, {
    // SQLite : pas de page de choix de la base au premier démarrage.
    env: { UPTIME_KUMA_DB_TYPE: 'sqlite', TZ: 'Africa/Bamako' },
    flags: published(3001),
  });
  await trial.startPostgres('postgres', published(5432));
  trial.migrate('postgres');
  trial.run('api', images.api, {
    env: {
      NODE_ENV: 'production',
      APP_ENV: 'development',
      PORT: '3333',
      PUBLIC_API_URL: 'http://api:3333',
      WEB_ORIGINS: 'http://web:3000',
      DATABASE_URL: trial.databaseUrl('postgres'),
      JWT_SECRET: secret(),
      ENCRYPTION_KEY: secret(),
      STORAGE_LOCAL_DIR: '/tmp/ortm-medias',
      MAIL_DRIVER: 'log',
      LIVE_PROVIDER: 'fake',
    },
    flags: published(3333),
  });
  trial.run('web', images.web, {
    env: { API_URL: 'http://api:3333', PUBLIC_WEB_URL: 'http://web:3000' },
    flags: published(3000),
  });
  const kumaUrl = `http://${trial.address('kuma', 3001)}`;
  await waitFor('API', () => answers(`http://${trial.address('api', 3333)}/api/v1/health/ready`), {
    timeout: 120,
  });
  await waitFor('Site', () => answers(`http://${trial.address('web', 3000)}/`), { timeout: 120 });
  await waitFor('Uptime Kuma', () => answers(`${kumaUrl}/setup`), { timeout: 240 });

  console.log('2. Réglage d’Uptime Kuma');
  const settings = {
    url: kumaUrl,
    username: 'essai',
    password,
    apiUrl: 'http://api:3333',
    webUrl: 'http://web:3000',
    backupToken,
    mail: {
      host: 'mailpit',
      port: 1025,
      plain: true,
      user: '',
      password: '',
      from: 'ORTM Supervision <supervision@ortm.test>',
      to: 'astreinte@ortm.test',
    },
  };
  await configureKuma(settings);
  // Deuxième passage : rien ne doit être créé en double.
  await configureKuma(settings);

  // Objets des courriels reçus.
  const mailUrl = `http://${trial.address('mailpit', 8025)}/api/v1/messages`;
  const subjects = async () =>
    (await (await fetch(mailUrl)).json()).messages.map((message) => message.Subject);
  // Attend un courriel et donne le temps écoulé depuis l'événement.
  const expectMail = async (subject, since) => {
    await waitFor(`Courriel « ${subject} »`, async () => (await subjects()).includes(subject), {
      timeout: 240,
    });
    const elapsed = (performance.now() - since) / 1000;
    console.log(`   reçu après ${seconds(elapsed)} : ${subject}`);
    return elapsed;
  };
  // Les sondes doivent d'abord voir les services en bon état : une première mesure, sans courriel.
  await new Promise((done) => setTimeout(done, 5000));
  if ((await subjects()).length > 0) throw new Error(`Alerte sans panne : ${await subjects()}`);

  console.log('3. Panne : la base et le site sont coupés');
  const down = performance.now();
  docker(['stop', '--time', '5', `${trial.name}-postgres`, `${trial.name}-web`]);
  // Pendant ce temps, une sauvegarde échoue puisque la base est coupée.
  const variables = {
    BACKUP_DATABASE_URL: trial.databaseUrl('postgres'),
    BACKUP_AGE_RECIPIENT: 'age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kudql0p0sm0c4vs',
    BACKUP_S3_ENDPOINT: 'http://coffre:3900',
    BACKUP_S3_BUCKET: 'sauvegardes',
    BACKUP_S3_ACCESS_KEY_ID: 'essai',
    BACKUP_S3_SECRET_ACCESS_KEY: 'essai',
    BACKUP_HEARTBEAT_URL: `http://kuma:3001/api/push/${backupToken}`,
  };
  const backup = tryDocker(
    ['run', '--rm', '--network', trial.name, ...envFlags(variables), BACKUP, 'sauvegarder'],
    variables,
  );
  if (backup.status === 0) throw new Error('La sauvegarde aurait dû échouer');
  const detected = await Promise.all([
    expectMail('[ORTM] API et base de données : EN PANNE', down),
    expectMail('[ORTM] Site public (accueil) : EN PANNE', down),
    expectMail('[ORTM] Sauvegarde quotidienne : EN PANNE', down),
  ]);

  console.log('4. Retour : la base et le site sont rallumés');
  const up = performance.now();
  docker(['start', `${trial.name}-postgres`, `${trial.name}-web`]);
  const recovered = await Promise.all([
    expectMail('[ORTM] API et base de données : rétabli', up),
    expectMail('[ORTM] Site public (accueil) : rétabli', up),
  ]);

  // Cinq courriels attendus, pas un de plus.
  const all = await subjects();
  if (all.length !== 5) throw new Error(`Courriels inattendus : ${all.join(' | ')}`);

  // Résultat, prêt pour le runbook.
  console.log(`
Essai réussi le ${new Date().toISOString().slice(0, 10)}
  alerte API et base      ${seconds(detected[0])}
  alerte site             ${seconds(detected[1])}
  alerte sauvegarde       ${seconds(detected[2])}
  retour API et base      ${seconds(recovered[0])}
  retour site             ${seconds(recovered[1])}`);
} finally {
  // Rien ne reste, même en cas d'échec.
  trial.cleanup();
}
