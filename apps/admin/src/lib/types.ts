// Formes des réponses de l'API utilisées par le back-office.
// Le contrat OpenAPI ne décrit pas encore les réponses REST (voir le README de
// packages/api-client), alors on les écrit ici à partir des services de l'API.

// Codes du domaine : rôles, permissions, statuts et actions des articles, statuts des directs.
import type {
  DOCUMENT_TYPES,
  EditorialAction,
  EditorialStatus,
  LiveStatus,
  PermissionCode,
  RoleCode,
} from '@ortm/domain';

// Erreur associée à un champ de formulaire.
export interface FieldError {
  // Chemin du champ, par exemple « title » ou « categoryIds.0 ».
  field: string;
  // Message en français.
  message: string;
}

// Erreur au format « problem+json » (RFC 9457), commune à l'API et au BFF.
export interface Problem {
  // Statut HTTP.
  status: number;
  // Code stable, par exemple VERSION_OBSOLETE.
  code: string;
  // Message en français, présentable tel quel.
  detail: string;
  // Erreurs par champ, parfois vide.
  errors?: FieldError[];
}

// Profil renvoyé par /auth/me.
export interface Me {
  // Identifiant du compte.
  id: string;
  // Rôle et rang hiérarchique.
  role: RoleCode;
  rank: number;
  // Permissions effectives, triées.
  permissions: PermissionCode[];
  // Identité affichée.
  email: string;
  username: string;
  displayName: string;
  // Double authentification activée sur le compte, et vérifiée pour cette session.
  mfaEnabled: boolean;
  mfaVerified: boolean;
  // Mot de passe provisoire à remplacer avant tout le reste.
  mustChangePassword: boolean;
}

// Page de résultats d'une liste.
export interface Page<T> {
  // Éléments de la page.
  items: T[];
  // Nombre total de résultats.
  total: number;
  // Numéro de la page et taille.
  page: number;
  pageSize: number;
  // Nombre de pages.
  pageCount: number;
}

// Image d'illustration telle que l'API l'expose.
export interface HeroImage {
  // Identifiant du média.
  id: string;
  // Adresse publique du fichier (servi par l'API).
  url: string;
  // Texte alternatif et crédit.
  altText: string;
  credit: string;
}

// Relecture enregistrée.
export interface Review {
  // Identifiant.
  id: string;
  // Version relue.
  version: number;
  // Décision prise.
  decision: 'APPROUVE' | 'A_CORRIGER';
  // Commentaire du relecteur.
  comment: string;
  // Nom du relecteur.
  reviewer: string;
  // Date de la décision.
  createdAt: string;
}

// Article tel que le back-office le reçoit.
export interface AdminArticle {
  // Identifiant et adresse publique.
  id: string;
  slug: string;
  // Textes.
  title: string;
  excerpt: string;
  body: string;
  // Signature affichée (celle saisie, sinon le nom de l'auteur).
  byline: string;
  // Illustration et son identifiant.
  hero: HeroImage | null;
  heroId: string | null;
  // Région et catégories.
  region: { name: string; slug: string } | null;
  regionId: string | null;
  categories: { id: string; name: string; slug: string }[];
  // Cycle éditorial.
  status: EditorialStatus;
  version: number;
  // Auteur d'origine.
  authorId: string;
  authorName: string;
  // Dates utiles.
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  scheduledAt: string | null;
  // Motif d'un retrait.
  archiveReason: string | null;
  // Actions possibles depuis le statut courant (sans tenir compte des droits).
  availableActions: EditorialAction[];
  // Historique des relectures, de la plus récente à la plus ancienne.
  reviews: Review[];
}

// Catégorie éditoriale.
export interface Category {
  // Identifiant.
  id: string;
  // Nom affiché.
  name: string;
}

// Région ou district.
export interface Region {
  // Identifiant.
  id: string;
  // Nom affiché.
  name: string;
}

// Média renvoyé après un téléversement.
export interface MediaAsset {
  // Identifiant.
  id: string;
  // Adresse publique, ou null pour un média privé.
  url: string | null;
  // Texte alternatif et crédit enregistrés.
  altText: string;
  credit: string;
  // Nom du fichier envoyé, type et poids (utiles pour un document).
  originalName?: string;
  mimeType?: string;
  sizeBytes?: number;
  // Taille d'une image, après réduction.
  width?: number | null;
  height?: number | null;
  // Analyse antivirus d'un document.
  scanStatus?: MediaScanStatus;
}

// Analyse antivirus d'un fichier : pas faite (image, ou antivirus coupé), en attente, sain ou
// infecté (le fichier est alors retiré).
export type MediaScanStatus = 'NON_ANALYSE' | 'EN_ATTENTE' | 'SAIN' | 'INFECTE';

// Chaîne de télévision ou de radio (liste /channels).
export interface Channel {
  // Identifiant.
  id: string;
  // Nom affiché et identifiant d'URL.
  name: string;
  slug: string;
  // TV ou RADIO.
  type: string;
}

// Direct tel que la régie le reçoit.
export interface AdminLive {
  // Identifiant et adresse publique (/directs/<slug> sur le site).
  id: string;
  slug: string;
  // Textes.
  title: string;
  description: string;
  // État du direct.
  status: LiveStatus;
  isLive: boolean;
  // Chaîne qui diffuse, s'il y en a une.
  channel: { name: string; slug: string } | null;
  // Début prévu, début réel et fin.
  scheduledStartAt: string;
  startedAt: string | null;
  endedAt: string | null;
  // Suivi : dernière vérification chez YouTube, et dernier problème constaté.
  checkedAt: string | null;
  lastError: string | null;
  // Date à laquelle le replay est devenu lisible.
  replayReadyAt: string | null;
  // Auteur de la planification.
  createdById: string;
}

// Paramètres à recopier dans l'encodeur (OBS, vMix...). Jamais enregistrés par le back-office.
export interface IngestInfo {
  // Adresse du serveur d'envoi.
  serverUrl: string;
  // Clé secrète du flux.
  streamKey: string;
}

// Jetons renvoyés par /auth/login et /auth/refresh. Ils ne sortent jamais du serveur Next.js.
export interface TokenPair {
  // Jeton d'accès de courte durée.
  accessToken: string;
  // Jeton de renouvellement à usage unique.
  refreshToken: string;
  // Durée de vie du jeton d'accès, en secondes.
  expiresIn: number;
}

// Statut de publication d'un communiqué ou d'un document.
export type PublicationStatus = 'BROUILLON' | 'PUBLIE' | 'ARCHIVE';

// Type d'un document de la Direction.
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// Fichier joint, tel que l'API le décrit (sans son emplacement de stockage).
export interface FileInfo {
  // Nom d'origine, type et poids.
  name: string;
  mimeType: string;
  sizeBytes: number;
  // Adresse de téléchargement publique (servie seulement une fois le contenu publié).
  downloadPath: string;
}

// Communiqué du Conseil des ministres, vu par le back-office.
export interface AdminCommunique {
  // Identifiant et adresse publique.
  id: string;
  slug: string;
  // Titre, date de la séance (AAAA-MM-JJ) et texte HTML.
  title: string;
  sessionDate: string;
  body: string;
  // Statut de publication.
  status: PublicationStatus;
  // Pièce jointe : description publique, identifiant du média et nom du fichier.
  file: FileInfo | null;
  documentId: string | null;
  fileName: string | null;
  // Analyse antivirus de la pièce jointe (null sans pièce jointe).
  fileScanStatus: MediaScanStatus | null;
  // Dates de création et de dernière modification.
  createdAt: string;
  updatedAt: string;
}

// Document de la Direction, vu par le back-office.
export interface AdminDocument {
  // Identifiant.
  id: string;
  // Appel d'offres, tarifs ou biographie d'un ancien directeur général.
  type: DocumentType;
  // Titre et présentation.
  title: string;
  description: string;
  // Année et région, facultatives.
  year: number | null;
  region: { name: string; slug: string } | null;
  regionId: string | null;
  // Date limite d'un appel d'offres.
  deadlineAt: string | null;
  // Première publication, et statut.
  publishedAt: string | null;
  status: PublicationStatus;
  // Fichier : description publique, identifiant du média et nom du fichier.
  file: FileInfo | null;
  mediaId: string | null;
  fileName: string | null;
  // Analyse antivirus du fichier (null sans fichier).
  fileScanStatus: MediaScanStatus | null;
  // Dates de création et de dernière modification.
  createdAt: string;
  updatedAt: string;
}

// Statut d'un compte.
export type UserStatus = 'INVITE' | 'ACTIF' | 'SUSPENDU';

// Compte, tel que l'API d'administration le renvoie (ni mot de passe, ni secret).
export interface AdminUser {
  // Identifiant et identité.
  id: string;
  email: string;
  username: string;
  displayName: string;
  jobTitle: string | null;
  // État du compte et double authentification.
  status: UserStatus;
  mfaEnabled: boolean;
  // Dernière connexion et création.
  lastLoginAt: string | null;
  createdAt: string;
  // Rôle et rang.
  role: { code: RoleCode; label: string; rank: number };
  // Permissions individuelles, éventuellement limitées dans le temps.
  grants: { permissionCode: PermissionCode; expiresAt: string | null }[];
}

// Rôle et ses permissions.
export interface RoleInfo {
  // Identifiant et code.
  id: string;
  code: RoleCode;
  // Libellé, rang hiérarchique, et attribuable par un formulaire (faux pour le Super-Admin).
  label: string;
  rank: number;
  assignable: boolean;
  // Permissions du rôle, triées.
  permissions: PermissionCode[];
}

// Permission du catalogue, avec son libellé.
export interface PermissionInfo {
  // Code technique.
  code: PermissionCode;
  // Phrase affichée.
  label: string;
}

// Redirection d'une ancienne adresse.
export interface RedirectRule {
  // Identifiant.
  id: string;
  // Ancienne adresse et nouvelle destination.
  fromPath: string;
  toPath: string;
  // 301 (définitive) ou 302 (temporaire).
  permanent: boolean;
  // Date de création.
  createdAt: string;
}

// Ligne du journal d'audit.
export interface AuditEntry {
  // Numéro (texte : JSON ne connaît pas les grands entiers).
  id: string;
  // Auteur de l'action (null pour une tâche automatique) et son nom.
  actorId: string | null;
  actor: { displayName: string } | null;
  // Action (« compte.creer »...), type et identifiant de l'élément touché.
  action: string;
  entityType: string;
  entityId: string | null;
  // Détails propres à l'action.
  details: Record<string, unknown> | null;
  // Adresse IP et identifiant de la requête.
  ip: string | null;
  requestId: string | null;
  // Moment de l'action.
  createdAt: string;
}

// Abonné à la lettre d'information.
export interface Subscriber {
  // Identifiant et adresse.
  id: string;
  email: string;
  // En attente de confirmation, confirmé ou désinscrit.
  status: 'EN_ATTENTE' | 'CONFIRME' | 'DESINSCRIT';
  // Date du consentement et de la confirmation.
  consentAt: string;
  confirmedAt: string | null;
}

// Avancement d'un numéro de la lettre d'information.
export type IssueStatus = 'PREPARATION' | 'EN_COURS' | 'TERMINE' | 'TERMINE_AVEC_ECHECS';

// Numéro de la lettre d'information (/admin/newsletter/issues).
export interface NewsletterIssue {
  // Identifiant, objet et texte.
  id: string;
  subject: string;
  body: string;
  // Auteur de l'envoi.
  createdBy: string;
  // Dates : création, liste des destinataires figée, fin de l'envoi.
  createdAt: string;
  preparedAt: string | null;
  completedAt: string | null;
  // Destinataires (null tant que la liste n'est pas préparée).
  recipientCount: number | null;
  // Courriels envoyés, en attente (nouvel essai prévu) et en échec définitif.
  sent: number;
  pending: number;
  failed: number;
  // Avancement.
  status: IssueStatus;
}

// Nom d'une file de tâches.
export type QueueName = 'media-analyse' | 'lettre-preparation' | 'lettre-envoi';

// État d'une file (/admin/jobs).
export interface QueueState {
  name: QueueName;
  label: string;
  // En attente (nouvel essai compris), en cours, abandonnées, et total gardé en base.
  queued: number;
  active: number;
  failed: number;
  total: number;
}

// Tâche abandonnée après tous ses essais.
export interface FailedJob {
  id: string;
  queue: QueueName;
  label: string;
  // Dernière erreur et nombre d'essais.
  error: string;
  attempts: number;
  createdAt: string;
  failedAt: string | null;
}

// Suivi de la file de tâches.
export interface QueueOverview {
  queues: QueueState[];
  failures: FailedJob[];
}

// Réglages du site, tels que /admin/settings les renvoie (clés à points).
export type SiteSettings = Record<string, unknown>;

// Réglages publics, avec les adresses des images (/settings).
export interface PublicSettings {
  // Adresse du logo, ou null.
  'site.logoUrl': string | null;
  // Adresse de la photo du bloc des communiqués, ou null.
  'site.communiquePhotoUrl': string | null;
}
