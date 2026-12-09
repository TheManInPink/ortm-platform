// Accès à l'API depuis le serveur Next.js. Ce fichier n'est importé que par des composants
// serveur : l'adresse interne de l'API n'est jamais envoyée au navigateur.

// Client typé et vérification de l'état de l'API.
import { checkApiHealth, createApiClient, type ApiHealth } from '@ortm/api-client';

// Adresse de l'API vue par le serveur. Variable sans préfixe NEXT_PUBLIC_ : elle reste côté
// serveur. En local, l'API tourne sur le port 3333.
export function apiUrl(): string {
  return process.env.API_URL || 'http://localhost:3333';
}

// État de l'API, avec l'identifiant de la requête du visiteur pour relier les journaux.
export function getApiHealth(requestId?: string): Promise<ApiHealth> {
  // Un client par appel : il ne garde aucun état.
  return checkApiHealth(createApiClient({ baseUrl: apiUrl() }), { requestId });
}
