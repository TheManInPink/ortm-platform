// Récupère un jeton de rafraîchissement YouTube et l'écrit dans .env, sans jamais l'afficher.
// Prérequis : YOUTUBE_CLIENT_ID et YOUTUBE_CLIENT_SECRET (client OAuth « Application de bureau »)
// déjà renseignés dans .env. Utilisation : pnpm youtube:auth

// Serveur HTTP local qui reçoit la réponse de Google.
import { createServer } from 'node:http';
// Aléa et empreintes pour PKCE et le paramètre « state ».
import { createHash, randomBytes } from 'node:crypto';
// Lecture et écriture de .env.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
// Ouverture du navigateur.
import { spawn } from 'node:child_process';
// Chemins.
import { resolve } from 'node:path';

// Fichier de configuration local.
const envFile = resolve(import.meta.dirname, '..', '.env');
// Sans .env, rien à faire.
if (!existsSync(envFile)) throw new Error('Lancez d’abord « pnpm env:setup ».');
// On charge les variables.
process.loadEnvFile(envFile);
// Identifiants du client OAuth créé dans Google Cloud.
const clientId = process.env.YOUTUBE_CLIENT_ID;
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
// On s'arrête avec un message clair s'ils manquent.
if (!clientId || !clientSecret)
  throw new Error('Renseignez YOUTUBE_CLIENT_ID et YOUTUBE_CLIENT_SECRET dans .env.');

// PKCE : un secret à usage unique protège l'échange même si le code était intercepté.
const verifier = randomBytes(32).toString('base64url');
// Le défi envoyé à Google est l'empreinte du secret.
const challenge = createHash('sha256').update(verifier).digest('base64url');
// « state » empêche qu'une autre page nous envoie un faux code.
const state = randomBytes(16).toString('base64url');

// Serveur temporaire sur un port libre choisi par le système, accessible seulement en local.
const server = createServer(async (request, response) => {
  // Adresse appelée par Google après le consentement.
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  // On ignore les autres requêtes du navigateur (icône, etc.).
  if (url.pathname !== '/') return response.writeHead(404).end();
  // Le texte affiché dans le navigateur à la fin.
  let message = 'Autorisation enregistrée. Vous pouvez fermer cet onglet.';
  try {
    // Refus de l'utilisateur ou erreur Google.
    if (url.searchParams.get('error')) throw new Error(`Google : ${url.searchParams.get('error')}`);
    // Le « state » doit être exactement celui qu'on a envoyé.
    if (url.searchParams.get('state') !== state) throw new Error('Réponse inattendue (state).');
    // On échange le code contre les jetons.
    const tokens = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        code: url.searchParams.get('code') ?? '',
        client_id: clientId,
        client_secret: clientSecret,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    }).then((r) => r.json());
    // Google ne renvoie de jeton de rafraîchissement que lors d'un vrai consentement.
    if (!tokens.refresh_token) throw new Error('Aucun jeton de rafraîchissement reçu.');
    // On remplace (ou on ajoute) la ligne dans .env.
    const content = readFileSync(envFile, 'utf8');
    const line = `YOUTUBE_REFRESH_TOKEN=${tokens.refresh_token}`;
    writeFileSync(
      envFile,
      /^YOUTUBE_REFRESH_TOKEN=.*$/m.test(content)
        ? content.replace(/^YOUTUBE_REFRESH_TOKEN=.*$/m, line)
        : `${content.trimEnd()}\n${line}\n`,
    );
    // Confirmation dans le terminal, sans le jeton.
    console.log('Jeton enregistré dans .env (YOUTUBE_REFRESH_TOKEN).');
  } catch (error) {
    // On affiche l'erreur dans les deux endroits.
    message = `Échec : ${error instanceof Error ? error.message : error}`;
    console.error(message);
    process.exitCode = 1;
  }
  // Réponse au navigateur puis arrêt du serveur.
  response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(message);
  server.close();
});

// Adresse de retour, connue une fois le port attribué.
let redirectUri = '';
// On démarre le serveur.
server.listen(0, '127.0.0.1', () => {
  // Port choisi par le système.
  const { port } = server.address();
  // Google accepte n'importe quel port en 127.0.0.1 pour un client « bureau ».
  redirectUri = `http://127.0.0.1:${port}`;
  // Page de consentement : accès à la gestion de la chaîne YouTube, hors ligne.
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/youtube',
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })}`;
  // On essaie d'ouvrir le navigateur, et on affiche l'adresse au cas où.
  console.log(`Ouvrez cette adresse si le navigateur ne s'ouvre pas :\n${authUrl}\n`);
  // Commande d'ouverture selon le système.
  const opener =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', authUrl.replaceAll('&', '^&')]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [authUrl]];
  // Lancement sans attendre.
  spawn(opener[0], opener[1], { stdio: 'ignore', detached: true }).unref();
});
