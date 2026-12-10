// En-têtes envoyés par le serveur Next.js à l'API, et appel brut à l'API.
// Le navigateur ne parle jamais à l'API : c'est toujours ce serveur qui l'appelle.

// Adresse de l'API vue par le serveur.
import { apiUrl } from '../api';

// Adresse IP du visiteur, si le serveur peut la connaître.
// Next.js recopie l'adresse de la connexion dans « x-forwarded-for » seulement quand l'en-tête
// manque. Derrière un hébergeur (Vercel) ou un proxy, c'est lui qui écrit l'en-tête : on
// prend alors la dernière adresse de la liste, celle ajoutée par le proxy le plus proche.
export function clientIp(source: Headers): string | null {
  // Liste « client, proxy1, proxy2 ».
  const forwarded = source.get('x-forwarded-for');
  // Dernière adresse de la liste, sans espaces.
  const last = forwarded?.split(',').at(-1)?.trim();
  // Une adresse IPv4 ou IPv6 ne contient que ces caractères.
  if (last && /^[0-9a-fA-F:.]{2,45}$/.test(last)) return last;
  // Sinon, l'en-tête posé par certains proxys.
  const real = source.get('x-real-ip')?.trim();
  // Même contrôle de forme.
  return real && /^[0-9a-fA-F:.]{2,45}$/.test(real) ? real : null;
}

// Prépare les en-têtes d'un appel à l'API.
export function upstreamHeaders(source: Headers, accessToken?: string): Headers {
  // En-têtes neufs : on ne recopie jamais en bloc ceux du navigateur (cookies compris).
  const headers = new Headers({ accept: 'application/json' });
  // Identifiant de corrélation posé par proxy.ts, sinon un nouveau.
  headers.set('x-request-id', source.get('x-request-id') ?? crypto.randomUUID());
  // Navigateur du visiteur : l'API le note dans l'historique de connexion.
  const userAgent = source.get('user-agent');
  if (userAgent) headers.set('user-agent', userAgent.slice(0, 300));
  // Adresse du visiteur, transmise avec le secret partagé : l'API ne la croit qu'avec lui.
  // Sans elle, l'API verrait toutes les connexions venir du serveur Next.js, et sa limite de
  // tentatives bloquerait tout le monde en même temps.
  const secret = process.env['BFF_SHARED_SECRET'];
  const ip = clientIp(source);
  if (secret && ip) {
    headers.set('x-bff-key', secret);
    headers.set('x-client-ip', ip);
  }
  // Jeton d'accès de la session, lu dans le cookie HttpOnly.
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  // En-têtes prêts.
  return headers;
}

// Appelle l'API. Le chemin commence après « /api/v1 », par exemple « /auth/me ».
export function fetchApi(path: string, init: RequestInit & { headers: Headers }) {
  // Jamais de cache : chaque réponse dépend de la personne connectée.
  return fetch(`${apiUrl()}/api/v1${path}`, {
    ...init,
    cache: 'no-store',
    // On n'attend pas plus de 15 secondes, pour ne pas bloquer la page.
    signal: AbortSignal.timeout(15_000),
  });
}
