// Libellés en français des codes de l'API, et mise en forme des dates.

// Codes du domaine.
import {
  ROLES,
  type Actor,
  type EditorialAction,
  type EditorialStatus,
  type LiveStatus,
  type RoleCode,
} from '@ortm/domain';
// Profil renvoyé par /auth/me.
import type { Me } from './types';

// Statuts d'un article.
export const STATUS_LABELS: Record<EditorialStatus, string> = {
  BROUILLON: 'Brouillon',
  EN_RELECTURE: 'En relecture',
  A_CORRIGER: 'À corriger',
  APPROUVE: 'Approuvé',
  PLANIFIE: 'Planifié',
  PUBLIE: 'Publié',
  ARCHIVE: 'Archivé',
};

// Texte des boutons d'action.
export const ACTION_LABELS: Record<EditorialAction, string> = {
  SOUMETTRE: 'Soumettre à la relecture',
  APPROUVER: 'Approuver',
  DEMANDER_CORRECTION: 'Demander une correction',
  PUBLIER: 'Publier maintenant',
  PLANIFIER: 'Planifier la publication',
  DEPLANIFIER: 'Annuler la planification',
  DEPUBLIER: 'Dépublier',
  ARCHIVER: 'Archiver',
  RESTAURER: 'Restaurer en brouillon',
};

// Message affiché quand l'action a réussi.
export const ACTION_DONE: Record<EditorialAction, string> = {
  SOUMETTRE: 'L’article est envoyé en relecture.',
  APPROUVER: 'L’article est approuvé.',
  DEMANDER_CORRECTION: 'L’article est renvoyé à son auteur pour correction.',
  PUBLIER: 'L’article est publié sur le site.',
  PLANIFIER: 'La publication est planifiée.',
  DEPLANIFIER: 'La planification est annulée.',
  DEPUBLIER: 'L’article est retiré du site et doit être corrigé.',
  ARCHIVER: 'L’article est archivé.',
  RESTAURER: 'L’article est redevenu un brouillon.',
};

// Statuts d'un direct, dits comme dans la régie.
export const LIVE_STATUS_LABELS: Record<LiveStatus, string> = {
  PLANIFIE: 'Planifié',
  EN_TEST: 'En test privé',
  EN_DIRECT: 'En direct',
  TERMINE: 'Terminé, replay en préparation',
  REPLAY_DISPONIBLE: 'Replay disponible',
  REPLAY_INDISPONIBLE: 'Replay indisponible',
  ANNULE: 'Annulé',
};

// Libellé d'un rôle, lu dans le catalogue du domaine.
export function roleLabel(role: RoleCode): string {
  // Définition du rôle, sinon le code brut.
  return ROLES.find((item) => item.code === role)?.label ?? role;
}

// Acteur du domaine construit à partir du profil, pour utiliser can() et les règles d'articles.
export function toActor(me: Me): Actor {
  // Les permissions deviennent un ensemble, comme côté API.
  return { id: me.id, role: me.role, rank: me.rank, permissions: new Set(me.permissions) };
}

// Date et heure lisibles. Les dates sont stockées en UTC, et Bamako est à UTC+0 toute l'année.
export function formatDateTime(iso: string): string {
  // Format français, par exemple « 9 déc. 2026, 14:05 ».
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Bamako',
  }).format(new Date(iso));
}
