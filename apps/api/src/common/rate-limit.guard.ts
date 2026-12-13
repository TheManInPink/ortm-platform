// Limitation de débit, pour REST comme pour GraphQL.

// Outils NestJS.
import { Injectable, type ExecutionContext } from '@nestjs/common';
// Conversion du contexte GraphQL.
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
// Garde standard.
import { ThrottlerGuard } from '@nestjs/throttler';
// Types Express.
import type { Request, Response } from 'express';
// Contexte de requête.
import { currentContext } from './request-context.js';

// Garde global.
@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  // Extrait requête et réponse du contexte.
  protected override getRequestResponse(context: ExecutionContext): {
    req: Request;
    res: Response;
  } {
    // Contexte GraphQL.
    if (context.getType<GqlContextType>() === 'graphql')
      return GqlExecutionContext.create(context).getContext<{ req: Request; res: Response }>();
    // Contexte REST.
    const http = context.switchToHttp();
    // Couple requête/réponse.
    return { req: http.getRequest<Request>(), res: http.getResponse<Response>() };
  }

  // Identifie l'appelant par l'adresse IP réelle du visiteur.
  protected override async getTracker(request: Request): Promise<string> {
    // Contexte de la requête.
    const context = currentContext();
    // Adresse vérifiée par le contexte (BFF de confiance), sinon adresse directe.
    const ip = context?.ip ?? request.ip ?? 'inconnue';
    // Un front de confiance qui lit pour lui-même a son propre compteur, séparé de celui d'un
    // visiteur qui viendrait de la même adresse (son plafond est réglé dans app.module.ts).
    return context?.trustedServer ? `serveur:${ip}` : ip;
  }
}
