// Règle Uptime Kuma (profil « supervision » de docker-compose) : compte administrateur, courriel
// d'alerte et trois sondes (API avec sa base, page d'accueil du site, sauvegarde quotidienne).
// On peut le relancer sans risque : ce qui existe déjà est remis à jour, rien n'est doublé.
// Utilisation : docker compose --profile supervision up -d, puis pnpm supervision:init
// Les réglages viennent de .env (voir .env.example, partie « Disponibilité »).

// Fichier .env.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
// Uptime Kuma n'a pas d'API HTTP pour ses réglages : son interface passe par socket.io.
import { io } from 'socket.io-client';

// Noms fixes : ils servent à retrouver ce qui existe déjà.
const NOTIFICATION = 'Courriel d’alerte';
const API = 'API et base de données';
const SITE = 'Site public (accueil)';
const BACKUP = 'Sauvegarde quotidienne';

// Objet et texte des courriels (gabarits Liquid d'Uptime Kuma).
const SUBJECT =
  '[ORTM] {{ name }} : {% if status contains "Down" %}EN PANNE{% elsif status contains "Up" %}rétabli{% else %}essai{% endif %}';
const BODY = `{{ name }}
État : {{ status }}
Adresse surveillée : {{ hostnameOrURL }}
Détail : {{ msg }}
Heure (Bamako) : {{ heartbeatJSON.localDateTime }}

Que faire : docs/runbooks/supervision-et-alertes.md`;

// Applique tous les réglages. Exportée pour l'essai d'alerte (supervision-essai.mjs).
export async function configureKuma(settings) {
  // Connexion à l'interface.
  const socket = io(settings.url, { transports: ['websocket'], reconnection: false });
  // Listes envoyées par le serveur juste après la connexion du compte.
  const received = {};
  for (const event of ['notificationList', 'monitorList'])
    received[event] = new Promise((done) => socket.once(event, done));
  await new Promise((done, fail) => {
    socket.once('connect', done);
    socket.once('connect_error', (error) =>
      fail(new Error(`Uptime Kuma ne répond pas sur ${settings.url} (${error.message})`)),
    );
  });
  // Envoie une commande et attend sa réponse ; « ok: false » devient une erreur.
  const ask = async (event, ...args) => {
    const answer = await socket.timeout(20_000).emitWithAck(event, ...args);
    if (answer?.ok === false) throw new Error(`Uptime Kuma, « ${event} » : ${answer.msg}`);
    return answer;
  };

  // Uptime Kuma branche ses commandes un instant après la connexion : une question posée trop tôt
  // est perdue sans erreur. On la repose donc jusqu'à la première réponse.
  const needSetup = async () => {
    for (let attempt = 0; attempt < 15; attempt += 1)
      try {
        return await socket.timeout(2000).emitWithAck('needSetup');
      } catch {
        // Pas encore de réponse : nouvel essai.
      }
    throw new Error(`Uptime Kuma est joignable sur ${settings.url}, mais il ne répond pas`);
  };

  try {
    // Premier démarrage : création du compte. Ensuite, simple connexion.
    const { username, password } = settings;
    if (await needSetup()) await ask('setup', username, password);
    const login = await ask('login', { username, password });
    if (!login.ok)
      throw new Error('Uptime Kuma demande un second facteur : passez par l’interface');

    // Courriel d'alerte, utilisé par défaut pour les sondes ajoutées à la main plus tard.
    const { mail } = settings;
    const existing = (await received.notificationList).find((item) => item.name === NOTIFICATION);
    const { id: notification } = await ask(
      'addNotification',
      {
        name: NOTIFICATION,
        type: 'smtp',
        isDefault: true,
        smtpHost: mail.host,
        smtpPort: mail.port,
        // 465 : chiffré dès la connexion. Sinon, STARTTLS, sauf pour la boîte de test locale.
        smtpSecure: mail.port === 465,
        smtpIgnoreSTARTTLS: mail.plain,
        smtpUsername: mail.user,
        smtpPassword: mail.password,
        smtpFrom: mail.from,
        smtpTo: mail.to,
        customSubject: SUBJECT,
        customBody: BODY,
      },
      existing?.id ?? null,
    );

    // Réglages communs. Une panne est annoncée après trois échecs de suite (le premier, puis deux
    // nouveaux essais à 20 s) : une coupure de quelques secondes ne réveille personne.
    const common = {
      active: true,
      interval: 60,
      retryInterval: 20,
      maxretries: 2,
      timeout: 15,
      // Un rappel toutes les 30 minutes tant que la panne dure.
      resendInterval: 30,
      notificationIDList: { [notification]: true },
      accepted_statuscodes: ['200-299'],
      maxredirects: 5,
      method: 'GET',
      // Prévient aussi avant la fin du certificat HTTPS.
      expiryNotification: true,
      ignoreTls: false,
      upsideDown: false,
      // Champs vides exigés par Uptime Kuma, même pour une simple sonde HTTP.
      conditions: [],
      kafkaProducerBrokers: [],
      kafkaProducerSaslOptions: { mechanism: 'None' },
      rabbitmqNodes: [],
    };
    const monitors = [
      {
        // Cette route interroge PostgreSQL : elle répond 503 quand la base est en panne.
        name: API,
        type: 'http',
        url: `${settings.apiUrl}/api/v1/health/ready`,
      },
      {
        // On cherche un mot de la page : une page d'erreur de l'hébergeur ne suffit pas.
        name: SITE,
        type: 'keyword',
        url: `${settings.webUrl}/`,
        keyword: 'ORTM',
      },
      {
        // Sonde inversée : c'est la sauvegarde qui appelle. Sans nouvelle pendant 25 heures, ou si
        // elle annonce un échec, l'alerte part.
        name: BACKUP,
        type: 'push',
        pushToken: settings.backupToken,
        interval: 25 * 3600,
        maxretries: 0,
        resendInterval: 0,
      },
    ];
    const current = Object.values(await received.monitorList);
    for (const monitor of monitors) {
      const known = current.find((item) => item.name === monitor.name);
      if (known) await ask('editMonitor', { ...known, ...common, ...monitor });
      else await ask('add', { ...common, ...monitor });
      console.log(`   ${known ? 'mise à jour' : 'créée'} : ${monitor.name}`);
    }
  } finally {
    socket.close();
  }
}

// Lancement direct : réglages lus dans .env.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = resolve(import.meta.dirname, '..', '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  const { env } = process;
  // Variables obligatoires, avec un message qui dit quoi faire.
  const required = ['KUMA_USERNAME', 'KUMA_PASSWORD', 'ALERT_EMAIL_TO', 'BACKUP_HEARTBEAT_TOKEN'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) {
    console.error(`À compléter dans .env (voir .env.example) : ${missing.join(', ')}`);
    process.exit(1);
  }
  // Sans serveur SMTP indiqué, les alertes vont dans la boîte de test locale (Mailpit).
  const host = env.ALERT_SMTP_HOST || 'mailpit';
  await configureKuma({
    url: env.KUMA_URL || 'http://localhost:3012',
    username: env.KUMA_USERNAME,
    password: env.KUMA_PASSWORD,
    // Adresses vues depuis le conteneur d'Uptime Kuma.
    apiUrl: env.MONITOR_API_URL || 'http://api:3333',
    webUrl: env.MONITOR_WEB_URL || 'http://web:3000',
    backupToken: env.BACKUP_HEARTBEAT_TOKEN,
    mail: {
      host,
      port: Number(env.ALERT_SMTP_PORT || (host === 'mailpit' ? 1025 : 587)),
      plain: host === 'mailpit',
      user: env.ALERT_SMTP_USER || '',
      password: env.ALERT_SMTP_PASSWORD || '',
      from: env.ALERT_EMAIL_FROM || 'ORTM Supervision <supervision@ortm.local>',
      to: env.ALERT_EMAIL_TO,
    },
  });
  console.log('Uptime Kuma est prêt. Coupez un service pour vérifier que le courriel arrive.');
}
