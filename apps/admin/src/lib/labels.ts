// Libellés en français des codes de l'API, et mise en forme des dates.

// Codes du domaine.
import {
  PERMISSIONS,
  ROLES,
  type Actor,
  type EditorialAction,
  type EditorialStatus,
  type LiveStatus,
  type PermissionCode,
  type RoleCode,
} from '@ortm/domain';
// Profil renvoyé par /auth/me, et codes de l'étape 6.
import type {
  DocumentType,
  IssueStatus,
  MediaScanStatus,
  Me,
  PublicationStatus,
  Subscriber,
  UserStatus,
} from './types';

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

// Date seule, par exemple « 9 déc. 2026 ».
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeZone: 'Africa/Bamako',
  }).format(new Date(iso));
}

// Date de calendrier « 2026-12-04 » écrite « 4 déc. 2026 », sans passer par un fuseau horaire.
export function formatDay(day: string): string {
  // Midi UTC : aucun fuseau ne peut faire changer le jour.
  return formatDate(`${day}T12:00:00.000Z`);
}

// Poids d'un fichier : « 245 Ko », « 1,2 Mo ».
export function formatSize(bytes: number): string {
  // Moins d'un kilo-octet.
  if (bytes < 1024) return `${bytes} octets`;
  // Kilo-octets, arrondis.
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  // Méga-octets, avec au plus une décimale et une virgule (« 1,5 Mo », « 20 Mo »).
  const mega = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
  return `${mega.format(bytes / (1024 * 1024))} Mo`;
}

// Permission individuelle d'un compte : « Consulter le journal d'audit (jusqu'au 31 déc. 2026) ».
// L'API renvoie une date complète (fin de journée en UTC), pas un jour seul : on la lit donc à
// l'heure de Bamako avec formatDate, et non avec formatDay.
export function grantLabel(grant: {
  permissionCode: PermissionCode;
  expiresAt: string | null;
}): string {
  // Nom de la permission en clair.
  const label = PERMISSIONS[grant.permissionCode];
  // Sans date de fin, la permission dure jusqu'à son retrait.
  return grant.expiresAt ? `${label} (jusqu’au ${formatDate(grant.expiresAt)})` : label;
}

// Statuts de publication d'un communiqué ou d'un document.
export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  BROUILLON: 'Brouillon',
  PUBLIE: 'Publié',
  ARCHIVE: 'Archivé',
};

// Types de documents de la Direction.
export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  APPEL_OFFRES: 'Appel d’offres',
  TARIF: 'Tarifs',
  BIOGRAPHIE_DG: 'Biographie d’un ancien DG',
};

// Statuts d'un compte.
export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  INVITE: 'Invité, pas encore activé',
  ACTIF: 'Actif',
  SUSPENDU: 'Suspendu',
};

// Statuts d'un abonné à la lettre d'information.
export const SUBSCRIBER_STATUS_LABELS: Record<Subscriber['status'], string> = {
  EN_ATTENTE: 'En attente de confirmation',
  CONFIRME: 'Confirmé',
  DESINSCRIT: 'Désinscrit',
};

// Analyse antivirus d'un fichier.
export const SCAN_STATUS_LABELS: Record<MediaScanStatus, string> = {
  NON_ANALYSE: 'Non analysé',
  EN_ATTENTE: 'Analyse antivirus en cours',
  SAIN: 'Analysé, aucun virus',
  INFECTE: 'Virus trouvé : fichier retiré',
};

// Avancement d'un numéro de la lettre d'information.
export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  PREPARATION: 'En préparation',
  EN_COURS: 'Envoi en cours',
  TERMINE: 'Envoyé',
  TERMINE_AVEC_ECHECS: 'Envoyé, avec des échecs',
};

// Familles d'actions du journal d'audit (début du code de l'action).
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  article: 'Articles',
  communique: 'Communiqués',
  document: 'Documents de la Direction',
  direct: 'Directs',
  journal: 'Journaux télévisés',
  emission: 'Émissions',
  episode: 'Épisodes',
  media: 'Médias',
  categorie: 'Catégories',
  region: 'Régions',
  chaine: 'Chaînes',
  parametres: 'Réglages du site',
  redirection: 'Redirections',
  lettre: 'Lettre d’information',
  compte: 'Comptes',
  role: 'Rôles',
  superadmin: 'Transfert du Super-Admin',
  motdepasse: 'Mots de passe',
  mfa: 'Double authentification',
  session: 'Sessions',
};

// Types d'éléments du journal d'audit.
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  Article: 'Article',
  Communique: 'Communiqué',
  InstitutionalDocument: 'Document de la Direction',
  LiveEvent: 'Direct',
  Newscast: 'Journal télévisé',
  Program: 'Émission',
  Episode: 'Épisode',
  MediaAsset: 'Média',
  Category: 'Catégorie',
  Region: 'Région',
  Channel: 'Chaîne',
  Setting: 'Réglages',
  Redirect: 'Redirection',
  NewsletterIssue: 'Numéro de la lettre',
  User: 'Compte',
  Role: 'Rôle',
  Session: 'Session',
};
