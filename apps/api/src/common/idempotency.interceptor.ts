// Idempotence : répéter une requête portant la même clé ne crée pas de doublon
// (indispensable sur réseau lent, où un formulaire peut être renvoyé).

// Outils NestJS.
import {
  Injectable,
  SetMetadata,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
// Lecture des métadonnées.
import { Reflector } from '@nestjs/core';
// Types et erreurs Prisma.
import { Prisma } from '@ortm/database';
// Type de réponse.
import type { Response } from 'express';
// Flux réactifs.
import { catchError, from, of, switchMap, type Observable } from 'rxjs';
// Accès à la base.
import { PrismaService } from '../infra/prisma.service.js';
// Empreinte.
import { sha256 } from './crypto.js';
// Requête avec acteur.
import { requestOf } from './decorators.js';
// Erreurs.
import { badRequest, conflict } from './errors.js';

// Métadonnée d'activation.
const IDEMPOTENT_KEY = 'ortm:idempotent';

// Active l'idempotence sur une route.
export const Idempotent = () => SetMetadata(IDEMPOTENT_KEY, true);

// Intercepteur global, inactif sans le décorateur ou sans l'en-tête.
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  // NestJS nous fournit ces services.
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  // Encadre l'exécution de la route.
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    // Route non concernée, ou appel GraphQL.
    if (
      context.getType() !== 'http' ||
      !this.reflector.get<boolean | undefined>(IDEMPOTENT_KEY, context.getHandler())
    )
      return next.handle();
    // Requête.
    const request = requestOf(context);
    // Clé fournie par le client.
    const key = request.header('idempotency-key');
    // En-tête facultatif.
    if (!key || !request.actor) return next.handle();
    // Format de la clé.
    if (!/^[\w-]{8,100}$/.test(key))
      throw badRequest('En-tête Idempotency-Key invalide', 'IDEMPOTENCE_CLE');
    // Identifiant composite.
    const id = { userId: request.actor.id, key };
    // Empreinte de la requête.
    const requestHash = sha256(
      `${request.method} ${request.originalUrl} ${JSON.stringify(request.body ?? null)}`,
    );
    // Réponse HTTP.
    const response = context.switchToHttp().getResponse<Response>();
    try {
      // Réserve la clé.
      await this.prisma.client.idempotencyKey.create({ data: { ...id, requestHash } });
    } catch (error) {
      // Toute autre erreur est transmise.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002')
        throw error;
      // Clé déjà connue.
      const known = await this.prisma.client.idempotencyKey.findUnique({
        where: { userId_key: id },
      });
      // Réutilisation pour une autre requête.
      if (known && known.requestHash !== requestHash)
        throw conflict('Cette clé a servi à une autre requête', 'IDEMPOTENCE_DIFFERENTE');
      // Première requête encore en cours.
      if (!known || known.statusCode === null)
        throw conflict('Requête identique en cours', 'IDEMPOTENCE_EN_COURS');
      // Rejoue la réponse mémorisée.
      response.status(known.statusCode).setHeader('idempotent-replayed', 'true');
      // Corps mémorisé.
      return of(known.response);
    }
    // Exécute la route.
    return next.handle().pipe(
      // Succès : mémorise la réponse telle qu'elle sera sérialisée.
      switchMap((body: unknown) =>
        from(
          this.prisma.client.idempotencyKey
            .update({
              where: { userId_key: id },
              data: {
                statusCode: response.statusCode,
                response: JSON.parse(JSON.stringify(body ?? null)) ?? Prisma.JsonNull,
              },
            })
            .then(() => body),
        ),
      ),
      // Échec : libère la clé pour permettre un nouvel essai.
      catchError((error: unknown) =>
        from(
          this.prisma.client.idempotencyKey
            .deleteMany({ where: { ...id, statusCode: null } })
            .then(() => {
              // Propage l'erreur d'origine.
              throw error;
            }),
        ),
      ),
    );
  }
}
