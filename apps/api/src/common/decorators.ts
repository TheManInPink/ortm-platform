// Décorateurs de sécurité : sans l'un d'eux, une route est refusée par défaut.

// Outils NestJS.
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
// Conversion du contexte GraphQL.
import { GqlExecutionContext, type GqlContextType } from '@nestjs/graphql';
// Codes de permission.
import type { PermissionCode } from '@ortm/domain';
// Type de requête Express.
import type { Request } from 'express';
// Type de l'acteur.
import type { AuthenticatedActor } from './actor.js';

// Clé de métadonnée décrivant l'accès.
export const ACCESS_KEY = 'ortm:access';

// Politique d'accès d'une route.
export interface AccessPolicy {
  // Niveau exigé.
  level: 'public' | 'authenticated' | 'permission';
  // Permissions toutes exigées.
  permissions: PermissionCode[];
  // Reste accessible quand un changement de mot de passe ou une MFA est exigé.
  accountSetup: boolean;
}

// Requête portant l'acteur authentifié.
export type ActorRequest = Request & { actor?: AuthenticatedActor };

// Route ouverte à tous.
export const Public = () =>
  SetMetadata(ACCESS_KEY, {
    level: 'public',
    permissions: [],
    accountSetup: false,
  } satisfies AccessPolicy);

// Route réservée à tout compte connecté.
export const Authenticated = () =>
  SetMetadata(ACCESS_KEY, {
    level: 'authenticated',
    permissions: [],
    accountSetup: false,
  } satisfies AccessPolicy);

// Route de mise en conformité du compte (mot de passe, MFA, déconnexion).
export const AccountSetup = () =>
  SetMetadata(ACCESS_KEY, {
    level: 'authenticated',
    permissions: [],
    accountSetup: true,
  } satisfies AccessPolicy);

// Route réservée aux détenteurs de permissions.
export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(ACCESS_KEY, {
    level: 'permission',
    permissions,
    accountSetup: false,
  } satisfies AccessPolicy);

// Extrait la requête HTTP d'un contexte REST ou GraphQL.
export function requestOf(context: ExecutionContext): ActorRequest {
  // Contexte GraphQL.
  if (context.getType<GqlContextType>() === 'graphql')
    return GqlExecutionContext.create(context).getContext<{ req: ActorRequest }>().req;
  // Contexte REST.
  return context.switchToHttp().getRequest<ActorRequest>();
}

// Injecte l'acteur authentifié dans un paramètre de méthode.
export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedActor => {
    // Le garde a déjà vérifié sa présence sur les routes protégées.
    const { actor } = requestOf(context);
    // Défense en profondeur contre une erreur de programmation.
    if (!actor) throw new Error('CurrentActor utilisé sur une route publique');
    // Acteur courant.
    return actor;
  },
);
