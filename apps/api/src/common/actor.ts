// Identité authentifiée utilisée par les services.

// Acteur minimal et vérification de permission définis dans le domaine.
import { can, type Actor, type PermissionCode } from '@ortm/domain';
// Erreur 403.
import { forbidden } from './errors.js';

// Acteur enrichi des informations de session.
export interface AuthenticatedActor extends Actor {
  // Session courante.
  sessionId: string;
  // Adresse électronique.
  email: string;
  // Nom d'utilisateur.
  username: string;
  // Nom affiché.
  displayName: string;
  // Double authentification active sur le compte.
  mfaEnabled: boolean;
  // Double authentification validée dans cette session.
  mfaVerified: boolean;
  // Changement de mot de passe exigé.
  mustChangePassword: boolean;
}

// Interrompt l'opération si la permission manque.
export function assertCan(actor: Actor, permission: PermissionCode): void {
  // Contrôle côté serveur, indépendant de ce que l'interface affiche.
  if (!can(actor, permission)) throw forbidden(`Permission requise : ${permission}`);
}
