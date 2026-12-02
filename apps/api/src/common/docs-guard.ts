// Protège Swagger (/docs) et la page GraphiQL par une authentification HTTP Basic.
// Sert en staging : la documentation reste consultable par l'équipe, mais pas par n'importe qui.
// Les appels GraphQL eux-mêmes (POST /graphql) ne sont pas concernés : ils ont leurs propres règles.

// Comparaison à temps constant.
import { createHash, timingSafeEqual } from 'node:crypto';
// Types Express.
import type { NextFunction, Request, Response } from 'express';

// Compare deux textes sans laisser deviner leur contenu par le temps de réponse.
function sameText(left: string, right: string): boolean {
  // On compare des empreintes de même longueur.
  const a = createHash('sha256').update(left).digest();
  const b = createHash('sha256').update(right).digest();
  // Comparaison à temps constant.
  return timingSafeEqual(a, b);
}

// Indique si la requête vise la documentation.
export function isDocsRequest(request: Request): boolean {
  // Swagger et son fichier OpenAPI.
  if (request.path === '/docs' || request.path.startsWith('/docs/')) return true;
  // GraphiQL : une page HTML demandée en GET sur /graphql.
  return (
    request.path === '/graphql' &&
    request.method === 'GET' &&
    (request.header('accept') ?? '').includes('text/html')
  );
}

// Fabrique l'intergiciel ; sans identifiants configurés, il laisse tout passer.
export function docsGuard(user?: string, password?: string) {
  // Intergiciel Express.
  return (request: Request, response: Response, next: NextFunction): void => {
    // Pas de protection demandée, ou requête qui ne vise pas la documentation.
    if (!user || !password || !isDocsRequest(request)) return next();
    // En-tête « Authorization: Basic base64(utilisateur:mot de passe) ».
    const [scheme, encoded] = (request.header('authorization') ?? '').split(' ');
    // On décode, en gardant tout ce qui suit le premier « : » comme mot de passe.
    const decoded = Buffer.from(encoded ?? '', 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    const givenUser = separator >= 0 ? decoded.slice(0, separator) : '';
    const givenPassword = separator >= 0 ? decoded.slice(separator + 1) : '';
    // Les deux comparaisons sont toujours faites, pour un temps de réponse constant.
    const userOk = sameText(givenUser, user);
    const passwordOk = sameText(givenPassword, password);
    // Accès accordé.
    if (scheme?.toLowerCase() === 'basic' && userOk && passwordOk) return next();
    // Sinon, le navigateur affiche sa fenêtre de connexion.
    response
      .status(401)
      .setHeader('www-authenticate', 'Basic realm="Documentation ORTM", charset="UTF-8"')
      .setHeader('cache-control', 'no-store')
      .type('text/plain')
      .send('Documentation protégée');
  };
}
