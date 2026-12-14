// Formes des réponses de l'API utilisées par le back-office.
// Le contrat OpenAPI ne décrit pas encore les réponses REST (voir le README de
// packages/api-client), alors on les écrit ici à partir des services de l'API.

// Codes du domaine : rôles, permissions, statuts et actions des articles, statuts des directs.
import type {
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
}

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
