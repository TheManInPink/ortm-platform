// Schémas Zod : contrat d'entrée unique, validé par l'API (REST et GraphQL) et réutilisé par le front.

// Bibliothèque de validation (compatible Standard Schema, reconnue nativement par NestJS 12).
import { z } from 'zod';
// Codes utilisés dans les énumérations.
import { PERMISSION_CODES, ROLE_CODES, type PermissionCode } from './permissions.js';
// Statuts éditoriaux.
import { EDITORIAL_STATUSES } from './editorial.js';

// ---------------------------------------------------------------------------------------
// Briques réutilisables
// ---------------------------------------------------------------------------------------

// Identifiant UUID.
export const idSchema = z.uuid('Identifiant invalide');
// Paramètre d'URL « id ».
export const idParamSchema = z.object({ id: idSchema });
// Identifiant lisible d'URL.
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Identifiant d’URL invalide')
  .max(120);
// Paramètre d'URL « slug ».
export const slugParamSchema = z.object({ slug: slugSchema });
// Date et heure ISO 8601 avec fuseau, obligatoire pour éviter toute ambiguïté.
export const instantSchema = z.iso.datetime({
  offset: true,
  error: 'Date et heure ISO 8601 avec fuseau attendues',
});
// Date de calendrier AAAA-MM-JJ.
export const daySchema = z.iso.date('Date AAAA-MM-JJ attendue');
// Texte court obligatoire.
const shortText = (max: number) => z.string().trim().min(1, 'Champ obligatoire').max(max);
// Adresse électronique normalisée en minuscules.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email('Adresse électronique invalide'));
// Nom d'utilisateur normalisé.
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$/,
    '3 à 30 caractères : lettres, chiffres, point, tiret',
  );
// Mot de passe : la longueur prime sur la complexité (recommandation NIST 800-63B).
export const passwordSchema = z
  .string()
  .min(12, '12 caractères au minimum')
  .max(128, '128 caractères au maximum');
// URL externe : uniquement HTTPS.
export const httpsUrlSchema = z.url({ protocol: /^https$/, error: 'URL HTTPS attendue' }).max(500);
// Booléen reçu sous forme de texte dans une URL.
const queryBoolean = z.enum(['true', 'false']).transform((value) => value === 'true');
// Pagination bornée : protège la base contre les demandes démesurées.
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

// ---------------------------------------------------------------------------------------
// Authentification et comptes
// ---------------------------------------------------------------------------------------

// Connexion par adresse électronique OU nom d'utilisateur.
export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3).max(254),
  password: z.string().min(1).max(128),
  otp: z.string().trim().min(6).max(20).optional(),
});
// Renouvellement ou fermeture de session.
export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});
// Changement de mot de passe par son titulaire.
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});
// Demande de réinitialisation.
export const forgotPasswordSchema = z.object({ email: emailSchema });
// Réinitialisation ou activation de compte avec un jeton reçu par courriel.
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  newPassword: passwordSchema,
});
// Code à usage unique.
export const otpSchema = z.object({
  otp: z.string().trim().min(6).max(20),
});
// Action sensible : mot de passe et code.
export const reauthSchema = z.object({
  password: z.string().min(1).max(128),
  otp: z.string().trim().min(6).max(20),
});
// Création d'un compte par un administrateur (une invitation est envoyée).
export const createUserSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  displayName: shortText(100),
  jobTitle: z.string().trim().max(100).optional(),
  role: z.enum(ROLE_CODES),
});
// Modification d'un compte.
export const updateUserSchema = z
  .object({
    email: emailSchema,
    displayName: shortText(100),
    jobTitle: z.string().trim().max(100).nullable(),
    role: z.enum(ROLE_CODES),
    status: z.enum(['ACTIF', 'SUSPENDU']),
  })
  .partial();
// Permissions individuelles, éventuellement limitées dans le temps.
export const userPermissionsSchema = z.object({
  grants: z
    .array(
      z.object({
        permission: z.enum(PERMISSION_CODES as [PermissionCode]),
        expiresAt: instantSchema.nullable().default(null),
      }),
    )
    .max(50),
});
// Permissions d'un rôle.
export const rolePermissionsSchema = z.object({
  permissions: z.array(z.enum(PERMISSION_CODES as [PermissionCode])).max(100),
});
// Transfert du rôle Super-Admin.
export const transferSuperAdminSchema = reauthSchema.extend({
  targetUserId: idSchema,
});
// Recherche de comptes.
export const userQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLE_CODES).optional(),
  status: z.enum(['ACTIF', 'SUSPENDU', 'INVITE']).optional(),
});

// ---------------------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------------------

// Champs rédactionnels.
const articleFields = {
  title: shortText(180),
  excerpt: z.string().trim().max(400).default(''),
  body: z.string().max(200_000).default(''),
  byline: z.string().trim().max(120).nullable().optional(),
  heroId: idSchema.nullable().optional(),
  regionId: idSchema.nullable().optional(),
  categoryIds: z.array(idSchema).max(5).default([]),
};
// Création d'un brouillon.
export const createArticleSchema = z.object(articleFields);
// Modification : la version lue est obligatoire (verrouillage optimiste → 409 en cas de conflit).
export const updateArticleSchema = z.object({
  version: z.number().int().min(1),
  title: articleFields.title.optional(),
  excerpt: z.string().trim().max(400).optional(),
  body: z.string().max(200_000).optional(),
  byline: articleFields.byline,
  heroId: articleFields.heroId,
  regionId: articleFields.regionId,
  categoryIds: z.array(idSchema).max(5).optional(),
});
// Changement de statut.
export const articleTransitionSchema = z
  .discriminatedUnion('action', [
    // Actions sans paramètre.
    z.object({
      action: z.enum(['SOUMETTRE', 'PUBLIER', 'DEPLANIFIER', 'RESTAURER']),
      version: z.number().int().min(1),
    }),
    // L'approbation peut être commentée.
    z.object({
      action: z.literal('APPROUVER'),
      version: z.number().int().min(1),
      comment: z.string().trim().max(2000).optional(),
    }),
    // Le renvoi en correction exige un commentaire.
    z.object({
      action: z.literal('DEMANDER_CORRECTION'),
      version: z.number().int().min(1),
      comment: shortText(2000),
    }),
    // La planification exige une date.
    z.object({
      action: z.literal('PLANIFIER'),
      version: z.number().int().min(1),
      scheduledAt: instantSchema,
    }),
    // Le retrait exige un motif.
    z.object({
      action: z.enum(['DEPUBLIER', 'ARCHIVER']),
      version: z.number().int().min(1),
      reason: shortText(500),
    }),
  ])
  .describe('Action éditoriale à appliquer');
// Mise à la une.
export const featureArticleSchema = z.object({
  featured: z.boolean(),
  rank: z.number().int().min(0).max(1000).default(0),
  until: instantSchema.nullable().default(null),
});
// Recherche publique.
export const articleQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(2).max(100).optional(),
  category: slugSchema.optional(),
  region: slugSchema.optional(),
  featured: queryBoolean.optional(),
  from: daySchema.optional(),
  to: daySchema.optional(),
});
// Recherche du back-office.
export const adminArticleQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(2).max(100).optional(),
  status: z.enum(EDITORIAL_STATUSES).optional(),
  mine: queryBoolean.optional(),
});

// ---------------------------------------------------------------------------------------
// Référentiels
// ---------------------------------------------------------------------------------------

// Catégorie.
export const categorySchema = z.object({
  name: shortText(60),
  position: z.number().int().min(0).max(1000).default(0),
  isActive: z.boolean().default(true),
});
// Région.
export const regionSchema = z.object({
  name: shortText(60),
  capital: z.string().trim().max(60).nullable().default(null),
  type: z.enum(['REGION', 'DISTRICT']).default('REGION'),
  position: z.number().int().min(0).max(1000).default(0),
});
// Chaîne (modification seulement : les chaînes sont créées par le seed).
export const channelUpdateSchema = z
  .object({
    name: shortText(60),
    description: z.string().trim().max(1000).nullable(),
    logoId: idSchema.nullable(),
    websiteUrl: httpsUrlSchema.nullable(),
    streamUrl: httpsUrlSchema.nullable(),
    streamKind: z.enum(['HLS', 'AUDIO', 'YOUTUBE']).nullable(),
    position: z.number().int().min(0).max(1000),
    isActive: z.boolean(),
  })
  .partial();

// ---------------------------------------------------------------------------------------
// Audiovisuel
// ---------------------------------------------------------------------------------------

// Statut de publication simple, pour les contenus sans relecture.
export const publicationStatusSchema = z.enum(['BROUILLON', 'PUBLIE', 'ARCHIVE']);
// Source de lecture d'un contenu.
const playbackFields = {
  provider: z.enum(['YOUTUBE', 'HLS', 'FICHIER']).nullable().default(null),
  mediaRef: z.string().trim().max(500).nullable().default(null),
};
// Édition d'un journal télévisé.
export const newscastSchema = z.object({
  slotId: idSchema,
  airDate: daySchema,
  title: shortText(180),
  summary: z.string().trim().max(2000).default(''),
  thumbnailId: idSchema.nullable().default(null),
  status: publicationStatusSchema.default('BROUILLON'),
  ...playbackFields,
});
// Recherche de journaux télévisés.
export const newscastQuerySchema = paginationSchema.extend({
  channel: slugSchema.optional(),
  slot: slugSchema.optional(),
  date: daySchema.optional(),
});
// Émission.
export const programSchema = z.object({
  title: shortText(120),
  description: z.string().trim().max(4000).default(''),
  channelId: idSchema,
  hostName: z.string().trim().max(120).nullable().default(null),
  regionId: idSchema.nullable().default(null),
  isSport: z.boolean().default(false),
  coverId: idSchema.nullable().default(null),
  position: z.number().int().min(0).max(1000).default(0),
  status: publicationStatusSchema.default('BROUILLON'),
});
// Recherche d'émissions.
export const programQuerySchema = paginationSchema.extend({
  channel: slugSchema.optional(),
  sport: queryBoolean.optional(),
  region: slugSchema.optional(),
});
// Épisode d'une émission.
export const episodeSchema = z.object({
  title: shortText(180),
  description: z.string().trim().max(4000).default(''),
  airedAt: instantSchema.nullable().default(null),
  durationSec: z.number().int().min(0).max(86_400).nullable().default(null),
  transcript: z.string().max(200_000).nullable().default(null),
  status: publicationStatusSchema.default('BROUILLON'),
  ...playbackFields,
});
// Planification d'un direct.
export const createLiveSchema = z.object({
  title: shortText(100),
  description: z.string().trim().max(4000).default(''),
  channelId: idSchema.nullable().default(null),
  thumbnailId: idSchema.nullable().default(null),
  scheduledStartAt: instantSchema,
});
// Recherche de directs et de replays.
export const liveQuerySchema = paginationSchema.extend({
  channel: slugSchema.optional(),
});

// ---------------------------------------------------------------------------------------
// Institution
// ---------------------------------------------------------------------------------------

// Communiqué du Conseil des ministres.
export const communiqueSchema = z.object({
  title: shortText(200),
  sessionDate: daySchema,
  body: z.string().max(200_000).default(''),
  documentId: idSchema.nullable().default(null),
  status: publicationStatusSchema.default('BROUILLON'),
});
// Filtres jour / mois / année.
export const communiqueQuerySchema = paginationSchema.extend({
  year: z.coerce.number().int().min(1960).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  day: z.coerce.number().int().min(1).max(31).optional(),
});
// Types de documents de la Direction.
// Les résultats du BAC et du DEF et les CV ont été retirés du projet à la demande de l'ORTM :
// ce sont des données personnelles (souvent de mineurs) qui n'ont pas leur place sur le site.
export const DOCUMENT_TYPES = ['APPEL_OFFRES', 'TARIF', 'BIOGRAPHIE_DG'] as const;
// Document institutionnel.
export const documentSchema = z.object({
  type: z.enum(DOCUMENT_TYPES),
  title: shortText(200),
  description: z.string().trim().max(2000).default(''),
  mediaId: idSchema.nullable().default(null),
  year: z.number().int().min(1960).max(2100).nullable().default(null),
  regionId: idSchema.nullable().default(null),
  deadlineAt: instantSchema.nullable().default(null),
  status: publicationStatusSchema.default('BROUILLON'),
});
// Recherche de documents.
export const documentQuerySchema = paginationSchema.extend({
  type: z.enum(DOCUMENT_TYPES).optional(),
  year: z.coerce.number().int().min(1960).max(2100).optional(),
  region: slugSchema.optional(),
});

// ---------------------------------------------------------------------------------------
// Site
// ---------------------------------------------------------------------------------------

// Métadonnées d'un téléversement.
export const mediaMetaSchema = z.object({
  altText: z.string().trim().max(300).default(''),
  credit: z.string().trim().max(120).default(''),
  visibility: z.enum(['PUBLIC', 'PRIVE']).default('PUBLIC'),
});
// Inscription à la lettre d'information (le champ « website » est un piège à robots).
export const newsletterSubscribeSchema = z.object({
  email: emailSchema,
  consent: z.literal(true, 'Le consentement est obligatoire'),
  website: z.string().max(200).optional(),
});
// Confirmation ou désinscription.
export const newsletterTokenSchema = z.object({
  token: z.string().min(20).max(200),
});
// Redirection d'une ancienne adresse.
export const redirectSchema = z.object({
  fromPath: z
    .string()
    .regex(/^\/(?!\/)[^\s\\]*$/, 'Chemin interne commençant par /')
    .max(300),
  toPath: z
    .string()
    .regex(/^\/(?!\/)[^\s\\]*$/, 'Chemin interne commençant par /')
    .max(300),
  permanent: z.boolean().default(true),
});
// Résolution d'une redirection.
export const redirectResolveSchema = z.object({
  path: z.string().startsWith('/').max(300),
});
// Paramètres modifiables du site : clés fermées, valeurs validées une à une.
export const settingsUpdateSchema = z
  .object({
    'site.logoMediaId': idSchema.nullable(),
    'site.communiquePhotoMediaId': idSchema.nullable(),
    'site.name': shortText(120),
    'contact.address': shortText(300),
    'contact.phone': shortText(40),
    'contact.email': emailSchema,
    'social.facebook': httpsUrlSchema.nullable(),
    'social.x': httpsUrlSchema.nullable(),
    'social.youtube': httpsUrlSchema.nullable(),
    'editorial.fourEyes': z.boolean(),
  })
  .partial()
  .strict();
// Consultation du journal d'audit.
export const auditQuerySchema = paginationSchema.extend({
  actorId: idSchema.optional(),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(60).optional(),
  entityId: z.string().trim().max(60).optional(),
});

// ---------------------------------------------------------------------------------------
// Types déduits des schémas
// ---------------------------------------------------------------------------------------

// Pagination validée.
export type Pagination = z.output<typeof paginationSchema>;
// Connexion.
export type LoginInput = z.output<typeof loginSchema>;
// Création de compte.
export type CreateUserInput = z.output<typeof createUserSchema>;
// Modification de compte.
export type UpdateUserInput = z.output<typeof updateUserSchema>;
// Permissions individuelles.
export type UserPermissionsInput = z.output<typeof userPermissionsSchema>;
// Recherche de comptes.
export type UserQuery = z.output<typeof userQuerySchema>;
// Création d'article.
export type CreateArticleInput = z.output<typeof createArticleSchema>;
// Modification d'article.
export type UpdateArticleInput = z.output<typeof updateArticleSchema>;
// Transition d'article.
export type ArticleTransitionInput = z.output<typeof articleTransitionSchema>;
// Mise à la une.
export type FeatureArticleInput = z.output<typeof featureArticleSchema>;
// Recherche publique d'articles.
export type ArticleQuery = z.output<typeof articleQuerySchema>;
// Recherche interne d'articles.
export type AdminArticleQuery = z.output<typeof adminArticleQuerySchema>;
// Journal télévisé.
export type NewscastInput = z.output<typeof newscastSchema>;
// Recherche de journaux.
export type NewscastQuery = z.output<typeof newscastQuerySchema>;
// Émission.
export type ProgramInput = z.output<typeof programSchema>;
// Recherche d'émissions.
export type ProgramQuery = z.output<typeof programQuerySchema>;
// Épisode.
export type EpisodeInput = z.output<typeof episodeSchema>;
// Direct.
export type CreateLiveInput = z.output<typeof createLiveSchema>;
// Recherche de directs.
export type LiveQuery = z.output<typeof liveQuerySchema>;
// Communiqué.
export type CommuniqueInput = z.output<typeof communiqueSchema>;
// Recherche de communiqués.
export type CommuniqueQuery = z.output<typeof communiqueQuerySchema>;
// Document.
export type DocumentInput = z.output<typeof documentSchema>;
// Recherche de documents.
export type DocumentQuery = z.output<typeof documentQuerySchema>;
// Paramètres.
export type SettingsUpdate = z.output<typeof settingsUpdateSchema>;
// Audit.
export type AuditQuery = z.output<typeof auditQuerySchema>;
