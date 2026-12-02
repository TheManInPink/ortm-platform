// Catalogue des permissions et des rôles : source unique de vérité du contrôle d'accès (RBAC).

// Chaque entrée associe un code technique stable à un libellé affichable dans le back-office.
export const PERMISSIONS = {
  // --- Articles ---
  'article:read:any': 'Lire tous les articles, y compris les brouillons',
  'article:create': 'Rédiger un article',
  'article:update:own': 'Modifier ses propres brouillons',
  'article:update:any': 'Corriger l’article d’un autre auteur',
  'article:submit': 'Soumettre un article à la relecture',
  'article:review': 'Approuver ou renvoyer un article en correction',
  'article:publish': 'Publier, planifier ou dépublier un article',
  'article:archive': 'Archiver un article',
  'article:feature': 'Mettre un article à la une',
  'article:delete': 'Supprimer logiquement un article',
  // --- Médias ---
  'media:create': 'Téléverser un média',
  'media:manage': 'Gérer tous les médias',
  // --- Référentiels ---
  'taxonomy:manage': 'Gérer les catégories et les régions',
  'channel:manage': 'Gérer les chaînes de télévision et de radio',
  // --- Audiovisuel ---
  'newscast:manage': 'Gérer les journaux télévisés',
  'program:manage': 'Gérer les émissions et leurs épisodes',
  'live:create': 'Planifier un direct',
  'live:operate': 'Démarrer et terminer un direct, obtenir la clé de diffusion',
  'live:manage': 'Gérer tous les directs',
  // --- Institution ---
  'communique:manage': 'Gérer les communiqués du Conseil des ministres',
  'document:manage': 'Gérer les documents de la Direction',
  'document:publish-sensitive': 'Publier un document contenant des données personnelles',
  // --- Site ---
  'newsletter:manage': 'Gérer les abonnés à la lettre d’information',
  'redirect:manage': 'Gérer les redirections des anciennes adresses',
  'settings:manage': 'Modifier les paramètres globaux du site',
  // --- Administration ---
  'user:read': 'Consulter les comptes',
  'user:manage': 'Créer, modifier et suspendre des comptes',
  'permission:grant': 'Accorder des permissions que l’on détient soi-même',
  'role:manage': 'Modifier les permissions des rôles',
  'audit:read': 'Consulter le journal d’audit',
} as const;

// Type regroupant tous les codes de permission valides.
export type PermissionCode = keyof typeof PERMISSIONS;

// Liste des codes, pratique pour les validations et le peuplement de la base.
export const PERMISSION_CODES = Object.keys(PERMISSIONS) as PermissionCode[];

// Codes des rôles prévus par le cahier des charges.
export const ROLE_CODES = [
  // Compte unique disposant de tous les droits.
  'SUPER_ADMIN',
  // Gestion des contenus et des comptes.
  'ADMIN',
  // Création, correction et relecture des contenus.
  'EDITEUR',
  // Rédaction de ses propres articles.
  'JOURNALISTE',
  // Aucun droit par défaut : permissions explicites uniquement.
  'PERSONNEL',
] as const;

// Type représentant un code de rôle.
export type RoleCode = (typeof ROLE_CODES)[number];

// Description complète d'un rôle.
export interface RoleDefinition {
  // Code technique.
  code: RoleCode;
  // Libellé affiché.
  label: string;
  // Rang hiérarchique : on ne gère que les comptes de rang strictement inférieur.
  rank: number;
  // Faux pour SUPER_ADMIN : ce rôle ne s'obtient que par un transfert contrôlé.
  assignable: boolean;
  // Permissions accordées par défaut.
  permissions: PermissionCode[];
}

// Permissions que seul le Super-Admin détient par défaut.
const SUPER_ADMIN_ONLY: PermissionCode[] = [
  // La modification des rôles change les droits de tout le monde.
  'role:manage',
];

// Définition initiale des rôles, appliquée par le seed.
export const ROLES: RoleDefinition[] = [
  {
    code: 'SUPER_ADMIN',
    label: 'Super-Admin',
    rank: 100,
    assignable: false,
    // Toutes les permissions du catalogue.
    permissions: PERMISSION_CODES,
  },
  {
    code: 'ADMIN',
    label: 'Administrateur',
    rank: 80,
    assignable: true,
    // Toutes les permissions sauf celles réservées au Super-Admin.
    permissions: PERMISSION_CODES.filter((code) => !SUPER_ADMIN_ONLY.includes(code)),
  },
  {
    code: 'EDITEUR',
    label: 'Éditeur',
    rank: 50,
    assignable: true,
    // Contenus uniquement : ni comptes, ni paramètres.
    permissions: [
      'article:read:any',
      'article:create',
      'article:update:own',
      'article:update:any',
      'article:submit',
      'article:review',
      'article:feature',
      'media:create',
      'newscast:manage',
      'program:manage',
      'communique:manage',
      'live:create',
    ],
  },
  {
    code: 'JOURNALISTE',
    label: 'Journaliste',
    rank: 30,
    assignable: true,
    // Ses propres articles uniquement.
    permissions: ['article:create', 'article:update:own', 'article:submit', 'media:create'],
  },
  {
    code: 'PERSONNEL',
    label: 'Autre personnel',
    rank: 10,
    assignable: true,
    // Refus par défaut : tout droit est accordé explicitement.
    permissions: [],
  },
];

// Identité minimale nécessaire aux décisions d'autorisation.
export interface Actor {
  // Identifiant du compte.
  id: string;
  // Rôle du compte.
  role: RoleCode;
  // Rang hiérarchique du rôle.
  rank: number;
  // Permissions effectives (rôle + permissions individuelles non expirées).
  permissions: ReadonlySet<PermissionCode>;
}

// Indique si l'acteur possède une permission donnée.
export function can(actor: Actor, permission: PermissionCode): boolean {
  // Recherche directe dans l'ensemble des permissions effectives.
  return actor.permissions.has(permission);
}

// Indique si l'acteur peut administrer un compte d'un certain rang.
export function canManageRank(actor: Actor, targetRank: number): boolean {
  // Strictement inférieur : un Admin ne peut ni gérer un autre Admin, ni le Super-Admin.
  return actor.rank > targetRank;
}

// Renvoie les permissions demandées que l'acteur ne détient pas lui-même (élévation interdite).
export function forbiddenGrants(
  actor: Actor,
  requested: readonly PermissionCode[],
): PermissionCode[] {
  // Une permission ne peut être accordée que par quelqu'un qui la possède.
  return requested.filter((permission) => !actor.permissions.has(permission));
}
