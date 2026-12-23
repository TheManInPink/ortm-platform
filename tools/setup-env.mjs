// Génère le fichier .env local avec des secrets aléatoires, sans jamais écraser un fichier existant.

// Fonctions de lecture/écriture de fichiers de Node.js.
import { existsSync, writeFileSync } from 'node:fs';
// Générateur cryptographique d'octets aléatoires.
import { randomBytes } from 'node:crypto';
// Construction d'un chemin absolu indépendant du dossier courant.
import { resolve } from 'node:path';

// Racine du dépôt : le dossier parent de « tools ».
const root = resolve(import.meta.dirname, '..');
// Emplacement du fichier à produire.
const target = resolve(root, '.env');

// Protection : on ne remplace jamais une configuration déjà présente.
if (existsSync(target)) {
  // Message d'information destiné au développeur.
  console.log('Le fichier .env existe déjà : aucune modification.');
  // Fin normale du script.
  process.exit(0);
}

// Produit une chaîne aléatoire utilisable dans une URL (mots de passe).
const token = (bytes) => randomBytes(bytes).toString('base64url');
// Mot de passe de l'utilisateur PostgreSQL local.
const dbPassword = token(18);

// Contenu du fichier : une ligne « CLÉ=valeur » par variable de .env.example.
const lines = [
  // Environnement de développement.
  'NODE_ENV=development',
  // Poste de développement.
  'APP_ENV=development',
  // Port de l'API.
  'PORT=3333',
  // URL de l'API en local.
  'PUBLIC_API_URL=http://localhost:3333',
  // URL du site en local.
  'PUBLIC_WEB_URL=http://localhost:3000',
  // Seul le site local est autorisé par CORS.
  'WEB_ORIGINS=http://localhost:3000',
  // Aucun proxy en local.
  'TRUST_PROXY=0',
  // Journalisation standard.
  'LOG_LEVEL=info',
  // Tâches planifiées actives.
  'JOBS_ENABLED=true',
  // GraphiQL disponible en développement.
  'GRAPHQL_INTROSPECTION=true',
  // Swagger disponible en développement.
  'SWAGGER_ENABLED=true',
  // Base de développement.
  `DATABASE_URL=postgresql://ortm:${dbPassword}@127.0.0.1:5433/ortm_dev`,
  // Base de test.
  `TEST_DATABASE_URL=postgresql://ortm:${dbPassword}@127.0.0.1:5433/ortm_test`,
  // Secret JWT de 48 octets.
  `JWT_SECRET=${token(48)}`,
  // Clé AES-256 : exactement 32 octets.
  `ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`,
  // Jeton d'accès de 15 minutes.
  'ACCESS_TOKEN_TTL_SECONDS=900',
  // Session de 14 jours au maximum.
  'REFRESH_TOKEN_TTL_DAYS=14',
  // Adresse fictive du Super-Admin local.
  'SEED_ADMIN_EMAIL=superadmin@ortm.local',
  // Nom d'utilisateur du Super-Admin local.
  'SEED_ADMIN_USERNAME=superadmin',
  // Mot de passe aléatoire du Super-Admin local.
  `SEED_ADMIN_PASSWORD=${token(15)}`,
  // Stockage sur disque.
  'STORAGE_DRIVER=local',
  // Dossier ignoré par Git.
  'STORAGE_LOCAL_DIR=.local/storage',
  // Paramètres S3 laissés vides en local.
  'S3_ENDPOINT=',
  'S3_REGION=',
  'S3_BUCKET=',
  'S3_ACCESS_KEY_ID=',
  'S3_SECRET_ACCESS_KEY=',
  // Liens signés valables 5 minutes.
  'SIGNED_URL_TTL_SECONDS=300',
  // Secret de Garage, utilisé seulement si on lance son profil Docker.
  `GARAGE_RPC_SECRET=${randomBytes(32).toString('hex')}`,
  // Pas d'antivirus en local tant que ClamAV n'est pas lancé (profil « antivirus »).
  'ANTIVIRUS_DRIVER=off',
  'CLAMAV_HOST=127.0.0.1',
  'CLAMAV_PORT=3310',
  'CLAMAV_TIMEOUT_MS=60000',
  // La file de tâches tourne dans l'API locale.
  'QUEUE_WORKERS_ENABLED=true',
  'QUEUE_POOL_SIZE=3',
  'QUEUE_POLL_SECONDS=2',
  // Les courriels sont affichés dans le journal.
  'MAIL_DRIVER=log',
  // Expéditeur fictif.
  'MAIL_FROM="ORTM <no-reply@ortm.local>"',
  // Paramètres SMTP laissés vides en local.
  'SMTP_HOST=',
  'SMTP_PORT=',
  'SMTP_USER=',
  'SMTP_PASSWORD=',
  // Directs simulés tant que les identifiants Google ne sont pas fournis.
  'LIVE_PROVIDER=fake',
  // Identifiants YouTube à compléter.
  'YOUTUBE_CLIENT_ID=',
  'YOUTUBE_CLIENT_SECRET=',
  'YOUTUBE_REFRESH_TOKEN=',
  // Directs non répertoriés pendant les essais.
  'YOUTUBE_PRIVACY=unlisted',
  // Mot de passe de la base Docker (docker-compose.yml).
  `POSTGRES_PASSWORD=${dbPassword}`,
  // Secret partagé avec les serveurs Next.js (même valeur pour l'API et pour Next.js).
  `BFF_SHARED_SECRET=${token(32)}`,
  // Secret de rafraîchissement du site public (même valeur pour l'API et pour le site).
  `REVALIDATE_SECRET=${token(32)}`,
  // Adresse par défaut : http://localhost:3000/api/revalidate.
  'REVALIDATE_URL=',
  // Facultative en local, obligatoire en production.
  'MFA_REQUIRED=false',
  // Limitation de débit active, avec les plafonds par défaut (visiteur, serveur du site).
  'RATE_LIMIT_ENABLED=true',
  'RATE_LIMIT_PER_MINUTE=',
  'RATE_LIMIT_SERVER_PER_MINUTE=',
  // Groupe de connexions.
  'DATABASE_POOL_SIZE=10',
  // Comptes de démonstration locaux.
  `DEMO_PASSWORD=${token(15)}`,
  // Erreurs, traces et mesures : éteintes tant que ces lignes sont vides.
  'SENTRY_DSN=',
  'RELEASE=',
  'OTEL_EXPORTER_OTLP_ENDPOINT=',
  'OTEL_EXPORTER_OTLP_HEADERS=',
  'DOCKER_SENTRY_DSN=',
  'DOCKER_OTEL_ENDPOINT=',
  // Clé du GlitchTip local (profil « erreurs »).
  `GLITCHTIP_SECRET_KEY=${token(48)}`,
  // Uptime Kuma local (profil « supervision ») : les alertes vont dans Mailpit.
  'KUMA_URL=http://localhost:3012',
  'KUMA_USERNAME=supervision',
  `KUMA_PASSWORD=${token(15)}`,
  'MONITOR_API_URL=',
  'MONITOR_WEB_URL=',
  'ALERT_EMAIL_TO=astreinte@ortm.local',
  'ALERT_EMAIL_FROM=',
  'ALERT_SMTP_HOST=',
  'ALERT_SMTP_PORT=',
  'ALERT_SMTP_USER=',
  'ALERT_SMTP_PASSWORD=',
  // Sauvegardes (profil « sauvegarde ») : clés à compléter, voir le runbook.
  'BACKUP_DATABASE_URL=',
  'BACKUP_TIME=02:30',
  'BACKUP_AGE_RECIPIENT=',
  'BACKUP_S3_ENDPOINT=',
  'BACKUP_S3_REGION=',
  'BACKUP_S3_BUCKET=',
  'BACKUP_S3_ACCESS_KEY_ID=',
  'BACKUP_S3_SECRET_ACCESS_KEY=',
  // Jeton partagé entre la sauvegarde et sa sonde.
  `BACKUP_HEARTBEAT_TOKEN=${randomBytes(16).toString('hex')}`,
  'BACKUP_HEARTBEAT_URL=',
  // Adresse de l'API pour les serveurs Next.js (site et back-office).
  'API_URL=http://localhost:3333',
  // Adresse publique du back-office : vide en local, l'origine est déduite de l'en-tête Host.
  'ADMIN_ORIGIN=',
];

// On écrit le fichier, lisible par son seul propriétaire (mode 600 sous Unix).
writeFileSync(target, lines.join('\n') + '\n', { mode: 0o600 });
// Confirmation sans afficher le moindre secret.
console.log('Fichier .env créé avec des secrets aléatoires.');
