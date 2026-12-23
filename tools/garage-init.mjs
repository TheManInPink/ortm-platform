// Prépare le Garage local (profil « stockage » de docker-compose) : rôle du nœud, compartiment
// « ortm-medias » et clé d'accès de l'API. On peut le relancer sans risque : ce qui existe déjà
// est gardé. À la fin, le script affiche les lignes à recopier dans .env.
// Utilisation : docker compose --profile stockage up -d, puis pnpm stockage:init

// Exécution de commandes.
import { execFileSync } from 'node:child_process';

// Nom du compartiment et de la clé.
const BUCKET = 'ortm-medias';
const KEY = 'ortm-api';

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

// 3. Compartiment (déjà présent : la commande échoue, ce n'est pas grave).
if (tryGarage('bucket', 'create', BUCKET)) console.log(`Compartiment ${BUCKET} créé.`);

// 4. Clé d'accès : créée une fois, puis relue.
if (!tryGarage('key', 'info', KEY)) garage('key', 'create', KEY);
const info = garage('key', 'info', KEY, '--show-secret');
const accessKey = /Key ID:\s*(\S+)/.exec(info)?.[1];
const secretKey = /Secret key:\s*(\S+)/.exec(info)?.[1];
if (!accessKey || !secretKey) throw new Error('Clé Garage illisible');

// 5. Droits de la clé sur le compartiment (lecture, écriture).
garage('bucket', 'allow', '--read', '--write', BUCKET, '--key', KEY);

// Lignes à recopier dans .env.
console.log(`
Garage est prêt. Pour que l'API l'utilise, mettez dans .env :
STORAGE_DRIVER=s3
S3_ENDPOINT=http://localhost:3900
S3_REGION=garage
S3_BUCKET=${BUCKET}
S3_ACCESS_KEY_ID=${accessKey}
S3_SECRET_ACCESS_KEY=${secretKey}`);
