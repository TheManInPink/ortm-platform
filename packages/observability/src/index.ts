// Point d'entrée commun de @ortm/observability : fonctions pures, utilisables partout.
// Le reste est séparé pour que le navigateur ne reçoive jamais le code du serveur :
// - @ortm/observability/server : envoi des erreurs, pour l'API et les serveurs Next.js ;
// - @ortm/observability/browser : attrape les erreurs dans le navigateur.

// Nettoyage des textes et des chemins.
export { scrubFilename, scrubPath, scrubText } from './lib/scrub.js';
// Forme d'un signalement du navigateur.
export { parseClientReport, type ClientReport } from './lib/client-report.js';
