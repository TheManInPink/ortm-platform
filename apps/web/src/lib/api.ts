// Adresses utilisées par le serveur Next.js du site public. Ces fonctions lisent des variables
// sans préfixe NEXT_PUBLIC_ : elles restent sur le serveur et ne partent jamais au navigateur.

// Adresse de l'API vue par le serveur Next.js. En local, l'API tourne sur le port 3333.
export function apiUrl(): string {
  return process.env['API_URL'] || 'http://localhost:3333';
}

// Adresse de l'API vue par le navigateur, pour les liens de téléchargement des pièces jointes.
// Elle diffère de API_URL quand le serveur joint l'API par un réseau interne (Docker).
export function publicApiUrl(): string {
  return (process.env['PUBLIC_API_URL'] || apiUrl()).replace(/\/$/, '');
}

// Adresse publique du site, pour les adresses canoniques, Open Graph et le plan du site.
export function siteUrl(): string {
  return (process.env['PUBLIC_WEB_URL'] || 'http://localhost:3000').replace(/\/$/, '');
}

// Le site peut-il être indexé par les moteurs de recherche ? Seulement en production : une
// copie de démonstration (staging) ou un poste local ne doit jamais apparaître dans Google.
// Sans APP_ENV, on reprend NODE_ENV, comme l'API (next start est en production).
export function indexingAllowed(): boolean {
  return (process.env['APP_ENV'] || process.env['NODE_ENV']) === 'production';
}
