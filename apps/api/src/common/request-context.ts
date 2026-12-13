// Contexte propre à chaque requête, accessible partout sans le transmettre en paramètre.

// Stockage asynchrone natif de Node.js.
import { AsyncLocalStorage } from 'node:async_hooks';
// Identifiants aléatoires et comparaison à temps constant.
import { randomUUID, timingSafeEqual, createHash } from 'node:crypto';
// Types Express.
import type { NextFunction, Request, Response } from 'express';
// Type de l'acteur authentifié.
import type { AuthenticatedActor } from './actor.js';

// Données conservées pendant une requête.
export interface RequestContext {
  // Identifiant de corrélation, renvoyé au client et présent dans les journaux.
  requestId: string;
  // Adresse IP du client.
  ip: string | null;
  // Navigateur ou application.
  userAgent: string | null;
  // Acteur authentifié, renseigné par le garde d'authentification.
  actor?: AuthenticatedActor;
  // Vrai quand un front de confiance (secret partagé correct) appelle pour lui-même, sans
  // adresse de visiteur : le serveur du site qui remplit son cache. Il a sa propre limite.
  trustedServer?: boolean;
}

// Conteneur du contexte.
const storage = new AsyncLocalStorage<RequestContext>();

// Renvoie le contexte courant (absent dans une tâche planifiée).
export function currentContext(): RequestContext | undefined {
  // On lit le conteneur.
  return storage.getStore();
}

// Exécute une fonction dans un contexte donné (utile aux tâches et aux tests).
export function runInContext<T>(context: RequestContext, callback: () => T): T {
  // On ouvre le conteneur.
  return storage.run(context, callback);
}

// Compare deux secrets sans révéler d'information par le temps de réponse.
function sameSecret(left: string, right: string): boolean {
  // Les empreintes ont toujours la même longueur.
  const a = createHash('sha256').update(left).digest();
  // Empreinte du second secret.
  const b = createHash('sha256').update(right).digest();
  // Comparaison à temps constant.
  return timingSafeEqual(a, b);
}

// Fabrique l'intergiciel qui ouvre le contexte de chaque requête.
export function requestContextMiddleware(bffSecret?: string) {
  // Intergiciel Express.
  return (request: Request, response: Response, next: NextFunction): void => {
    // Identifiant fourni par un client de confiance, s'il a un format sûr.
    const provided = request.header('x-request-id');
    // Sinon un identifiant neuf (évite l'injection dans les journaux).
    const requestId = provided && /^[\w-]{8,64}$/.test(provided) ? provided : randomUUID();
    // Secret présenté par le BFF.
    const bffKey = request.header('x-bff-key');
    // Adresse IP du visiteur transmise par le BFF.
    const bffIp = request.header('x-client-ip');
    // Le front (BFF du back-office ou serveur du site) n'est cru que si le secret est correct.
    const trustedKey = Boolean(bffSecret && bffKey && sameSecret(bffKey, bffSecret));
    // Avec une adresse de visiteur, le front appelle pour ce visiteur : on retient son adresse.
    const ip = trustedKey && bffIp ? bffIp : (request.ip ?? null);
    // Sans adresse de visiteur, le front lit pour lui-même.
    const trustedServer = trustedKey && !bffIp;
    // Renvoie l'identifiant au client pour faciliter l'assistance.
    response.setHeader('x-request-id', requestId);
    // Mémorise l'identifiant pour la journalisation HTTP.
    (request as Request & { id?: string }).id = requestId;
    // Poursuit le traitement dans le contexte.
    storage.run(
      {
        requestId,
        ip,
        trustedServer,
        // Longueur bornée avant tout enregistrement.
        userAgent: request.header('user-agent')?.slice(0, 300) ?? null,
      },
      next,
    );
  };
}
