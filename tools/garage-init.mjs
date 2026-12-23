// Prépare le Garage local (profil « stockage » de docker-compose) : rôle du nœud, compartiment
// « ortm-medias » avec la clé de l'API, et compartiment « ortm-sauvegardes » avec une autre clé.
// Ainsi, une clé volée à l'API ne permet ni de lire ni d'effacer les sauvegardes. On peut le relancer sans risque : ce qui existe déjà
// est gardé. À la fin, le script affiche les lignes à recopier dans .env.
// Utilisation : docker compose --profile stockage up -d, puis pnpm stockage:init

// Exécution de commandes.
import { execFileSync } from 'node:child_process';

// Lance « garage <arguments> » dans le conteneur et renvoie sa sortie.
function garage(...args) {
  return execFileSync('docker', ['compose', 'exec', '-T', 'garage', '/garage', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

// Lance une commande qui peut échouer parce que l'élément existe déjà.
function tryGarage(...args) {
  try {
    return garage(...args);
  } catch {
    return null;
  }
}

// 1. Identifiant du nœud (premier mot hexadécimal de « garage node id »).
const nodeId = /^([0-9a-f]{16,})/m.exec(garage('node', 'id', '-q'))?.[1];
if (!nodeId) throw new Error('Identifiant du nœud Garage introuvable : le conteneur tourne-t-il ?');

// 2. Rôle du nœud : une zone, 10 Go. Seulement si aucun rôle n'est encore appliqué.
const layout = garage('layout', 'show');
if (!layout.includes(nodeId.slice(0, 16)) || /No nodes currently have a role/i.test(layout)) {
  garage('layout', 'assign', '-z', 'local', '-c', '10G', nodeId.slice(0, 16));
  garage('layout', 'apply', '--version', '1');
  console.log('Rôle du nœud appliqué.');
}

// 3. Compartiment et clé d'accès, avec le droit de lire et d'écrire dans celui-là seulement.
function prepare(bucket, key) {
  // Déjà présent : la commande échoue, ce n'est pas grave.
  if (tryGarage('bucket', 'create', bucket)) console.log(`Compartiment ${bucket} créé.`);
  // Clé créée une fois, puis relue.
  if (!tryGarage('key', 'info', key)) garage('key', 'create', key);
  const info = garage('key', 'info', key, '--show-secret');
  const accessKey = /Key ID:\s*(\S+)/.exec(info)?.[1];
  const secretKey = /Secret key:\s*(\S+)/.exec(info)?.[1];
  if (!accessKey || !secretKey) throw new Error('Clé Garage illisible');
  garage('bucket', 'allow', '--read', '--write', bucket, '--key', key);
  return { accessKey, secretKey };
}
const media = prepare('ortm-medias', 'ortm-api');
const backups = prepare('ortm-sauvegardes', 'ortm-sauvegarde');

// Lignes à recopier dans .env.
console.log(`
Garage est prêt. Pour que l'API l'utilise, mettez dans .env :
STORAGE_DRIVER=s3
S3_ENDPOINT=http://localhost:3900
S3_REGION=garage
S3_BUCKET=ortm-medias
S3_ACCESS_KEY_ID=${media.accessKey}
S3_SECRET_ACCESS_KEY=${media.secretKey}

Pour le profil « sauvegarde » :
BACKUP_S3_ACCESS_KEY_ID=${backups.accessKey}
BACKUP_S3_SECRET_ACCESS_KEY=${backups.secretKey}`);
