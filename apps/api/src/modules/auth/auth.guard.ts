// Garde global : authentification puis autorisation, REFUS PAR DÉFAUT.

// Outils NestJS.
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
// Lecture des métadonnées.
import { Reflector } from '@nestjs/core';
// Vérification de permission.
import { can } from '@ortm/domain';
// Métadonnées d'accès.
import { ACCESS_KEY, requestOf, type AccessPolicy } from '../../common/decorators.js';
// Erreurs.
import { forbidden, unauthorized } from '../../common/errors.js';
// Contexte de requête.
import { currentContext } from '../../common/request-context.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Service d'authentification.
import { AuthService } from './auth.service.js';

// Rang à partir duquel la double authentification est imposée (administrateurs).
const MFA_RANK = 80;

// Garde appliqué à toutes les routes REST et à tous les résolveurs GraphQL racine.
@Injectable()
export class AuthGuard implements CanActivate {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  // Décide si la requête peut continuer.
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Politique déclarée sur la méthode, sinon sur la classe.
    const policy = this.reflector.getAllAndOverride<AccessPolicy | undefined>(ACCESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // Aucune politique : la route a été oubliée, elle est donc fermée.
    if (!policy) throw forbidden('Route sans politique d’accès');
    // Route publique.
    if (policy.level === 'public') return true;
    // Requête HTTP sous-jacente.
    const request = requestOf(context);
    // Jeton porteur.
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    // Acteur (déjà résolu si plusieurs champs GraphQL sont demandés).
    const actor =
      request.actor ??
      (scheme?.toLowerCase() === 'bearer' && token ? await this.auth.authenticate(token) : null);
    // Non authentifié.
    if (!actor) throw unauthorized();
    // Mémorise l'acteur pour la suite.
    request.actor = actor;
    // Rend l'acteur disponible à l'audit.
    const requestContext = currentContext();
    // Absent seulement dans des tests unitaires.
    if (requestContext) requestContext.actor = actor;
    // Mise en conformité du compte : toujours possible.
    if (policy.accountSetup) return true;
    // Mot de passe provisoire.
    if (actor.mustChangePassword)
      throw forbidden('Changez d’abord votre mot de passe', 'MOT_DE_PASSE_A_CHANGER');
    // Double authentification des administrateurs.
    if (this.env.MFA_REQUIRED && actor.rank >= MFA_RANK && !actor.mfaVerified)
      throw forbidden('Activez la double authentification', 'MFA_A_ACTIVER');
    // Toutes les permissions demandées sont exigées.
    for (const permission of policy.permissions)
      // On vérifie les droits.
      if (!can(actor, permission)) throw forbidden(`Permission requise : ${permission}`);
    // Accès accordé.
    return true;
  }
}
