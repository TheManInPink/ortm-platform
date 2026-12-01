// Exécute la collection Postman contre l'API locale avec les comptes de démonstration.
// Prérequis : base démarrée, « pnpm db:seed:demo » et API lancée (« pnpm dev:api »).

// Exécution de la CLI Postman.
import { spawnSync } from 'node:child_process';
// Présence du fichier .env.
import { existsSync } from 'node:fs';
// Chemins absolus.
import { resolve } from 'node:path';

// Racine du dépôt.
const root = resolve(import.meta.dirname, '..');
// Variables locales.
if (existsSync(resolve(root, '.env'))) process.loadEnvFile(resolve(root, '.env'));
// Adresse de l'API ; 127.0.0.1 évite les délais de résolution IPv6 sous Windows.
const baseUrl = process.env.POSTMAN_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? '3333'}`;
// Mot de passe de démonstration.
const password = process.env.DEMO_PASSWORD;
// Configuration obligatoire.
if (!password) {
  // Message explicite.
  console.error('DEMO_PASSWORD absente de .env : voir .env.example.');
  // Code d'erreur.
  process.exit(1);
}

// Lance la collection ; les valeurs passent en variables, rien n'est écrit sur le disque.
const result = spawnSync(
  'postman',
  [
    'collection',
    'run',
    'postman/collections/ORTM-API',
    '--env-var',
    `baseUrl=${baseUrl}`,
    '--env-var',
    `demoPassword=${password}`,
    '--bail',
    // Aucun résultat n'est envoyé aux services Postman : exécution purement locale.
    '--no-report-events',
  ],
  // « shell » est nécessaire pour les commandes .cmd sous Windows.
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
);
// Propage le résultat (utile en CI).
process.exit(result.status ?? 1);
