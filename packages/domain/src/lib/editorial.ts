// Cycle de vie éditorial d'un article : machine à états pure, sans base de données ni HTTP.
// Elle fusionne les deux cycles du cahier des charges :
// BROUILLON → EN_RELECTURE → (A_CORRIGER | APPROUVE) → (PLANIFIE | PUBLIE) → ARCHIVE.

// Vérification d'une permission, et types des acteurs et des permissions.
import { can, type Actor, type PermissionCode } from './permissions.js';

// Statuts possibles d'un article.
export const EDITORIAL_STATUSES = [
  // Rédaction en cours.
  'BROUILLON',
  // Soumis, en attente de décision.
  'EN_RELECTURE',
  // Renvoyé à l'auteur avec un commentaire obligatoire.
  'A_CORRIGER',
  // Validé, prêt à être publié.
  'APPROUVE',
  // Validé, publication automatique à une date future.
  'PLANIFIE',
  // Visible du public.
  'PUBLIE',
  // Retiré du public, conservé pour l'historique.
  'ARCHIVE',
] as const;

// Type représentant un statut.
export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];

// Actions pouvant faire évoluer un article.
export const EDITORIAL_ACTIONS = [
  // Envoyer en relecture.
  'SOUMETTRE',
  // Accepter le contenu.
  'APPROUVER',
  // Renvoyer pour correction.
  'DEMANDER_CORRECTION',
  // Rendre public immédiatement.
  'PUBLIER',
  // Programmer une publication.
  'PLANIFIER',
  // Annuler une programmation.
  'DEPLANIFIER',
  // Retirer du public en vue d'une correction.
  'DEPUBLIER',
  // Retirer définitivement du public.
  'ARCHIVER',
  // Remettre une archive en brouillon.
  'RESTAURER',
] as const;

// Type représentant une action.
export type EditorialAction = (typeof EDITORIAL_ACTIONS)[number];

// Règle de transition.
interface TransitionRule {
  // Statuts depuis lesquels l'action est permise.
  from: readonly EditorialStatus[];
  // Statut obtenu.
  to: EditorialStatus;
  // Permission exigée.
  permission: PermissionCode;
}

// Table complète des transitions : toute combinaison absente est refusée.
export const EDITORIAL_TRANSITIONS: Record<EditorialAction, TransitionRule> = {
  // L'auteur envoie son brouillon (ou sa correction) en relecture.
  SOUMETTRE: {
    from: ['BROUILLON', 'A_CORRIGER'],
    to: 'EN_RELECTURE',
    permission: 'article:submit',
  },
  // Le relecteur valide.
  APPROUVER: {
    from: ['EN_RELECTURE'],
    to: 'APPROUVE',
    permission: 'article:review',
  },
  // Le relecteur refuse ; un commentaire est exigé par le service.
  DEMANDER_CORRECTION: {
    from: ['EN_RELECTURE', 'APPROUVE'],
    to: 'A_CORRIGER',
    permission: 'article:review',
  },
  // Publication immédiate d'un contenu déjà approuvé.
  PUBLIER: {
    from: ['APPROUVE', 'PLANIFIE'],
    to: 'PUBLIE',
    permission: 'article:publish',
  },
  // Publication différée.
  PLANIFIER: {
    from: ['APPROUVE', 'PLANIFIE'],
    to: 'PLANIFIE',
    permission: 'article:publish',
  },
  // Retour à l'état approuvé avant l'échéance.
  DEPLANIFIER: {
    from: ['PLANIFIE'],
    to: 'APPROUVE',
    permission: 'article:publish',
  },
  // Correction d'un article publié : il repasse par la relecture.
  DEPUBLIER: {
    from: ['PUBLIE'],
    to: 'A_CORRIGER',
    permission: 'article:publish',
  },
  // Retrait du public avec motif.
  ARCHIVER: {
    from: ['BROUILLON', 'A_CORRIGER', 'APPROUVE', 'PLANIFIE', 'PUBLIE'],
    to: 'ARCHIVE',
    permission: 'article:archive',
  },
  // Une archive redevient un brouillon et devra être relue.
  RESTAURER: {
    from: ['ARCHIVE'],
    to: 'BROUILLON',
    permission: 'article:archive',
  },
};

// Indique si une action est permise depuis un statut.
export function canTransition(status: EditorialStatus, action: EditorialAction): boolean {
  // On cherche le statut courant dans les origines autorisées.
  return EDITORIAL_TRANSITIONS[action].from.includes(status);
}

// Liste les actions possibles depuis un statut (utile pour afficher les boutons du back-office).
export function availableActions(status: EditorialStatus): EditorialAction[] {
  // Filtre l'ensemble des actions.
  return EDITORIAL_ACTIONS.filter((action) => canTransition(status, action));
}

// Statuts dans lesquels l'auteur peut encore modifier son texte.
export const AUTHOR_EDITABLE_STATUSES: readonly EditorialStatus[] = [
  // Rédaction initiale.
  'BROUILLON',
  // Correction demandée.
  'A_CORRIGER',
];

// Statuts dans lesquels un éditeur peut corriger le texte d'autrui.
export const EDITOR_EDITABLE_STATUSES: readonly EditorialStatus[] = [
  // Rédaction initiale.
  'BROUILLON',
  // Correction demandée.
  'A_CORRIGER',
  // Corrections mineures pendant la relecture.
  'EN_RELECTURE',
];

// Données minimales d'un article pour décider de ce qu'un acteur peut en faire.
export interface ArticleOwnership {
  // Auteur d'origine, qui ne change jamais.
  authorId: string;
  // Statut courant.
  status: EditorialStatus;
}

// Indique si l'acteur peut modifier le texte d'un article. C'est la même règle pour l'API, qui
// refuse la modification, et pour le back-office, qui n'affiche alors pas le formulaire.
export function canEditArticle(actor: Actor, article: ArticleOwnership): boolean {
  // L'auteur modifie son article en brouillon ou quand une correction est demandée.
  const asAuthor =
    article.authorId === actor.id &&
    can(actor, 'article:update:own') &&
    AUTHOR_EDITABLE_STATUSES.includes(article.status);
  // Un éditeur peut aussi corriger pendant la relecture.
  const asEditor =
    can(actor, 'article:update:any') && EDITOR_EDITABLE_STATUSES.includes(article.status);
  // Une seule des deux suffit.
  return asAuthor || asEditor;
}

// Actions qu'un acteur peut lancer sur un article : celles du statut courant, filtrées par ses
// permissions. Le back-office s'en sert pour n'afficher que les boutons utiles. L'API revérifie
// tout, et certaines règles ne se voient qu'à l'envoi (quatre yeux, article incomplet).
export function allowedArticleActions(actor: Actor, article: ArticleOwnership): EditorialAction[] {
  // On part des actions permises par la machine à états.
  return availableActions(article.status).filter(
    (action) =>
      // La permission de l'action est exigée.
      can(actor, EDITORIAL_TRANSITIONS[action].permission) &&
      // On ne soumet que son propre article, sauf avec le droit de corriger celui d'autrui.
      (action !== 'SOUMETTRE' || article.authorId === actor.id || can(actor, 'article:update:any')),
  );
}

// Données minimales pour décider de la visibilité publique.
export interface PublishableState {
  // Statut courant.
  status: EditorialStatus;
  // Date de publication effective.
  publishedAt: Date | null;
  // Date de suppression logique.
  deletedAt: Date | null;
}

// Règle unique de visibilité : publié, non supprimé et publishedAt ≤ maintenant.
export function isPublic(article: PublishableState, now: Date): boolean {
  // Les trois conditions doivent être réunies.
  return (
    article.status === 'PUBLIE' &&
    article.deletedAt === null &&
    article.publishedAt !== null &&
    article.publishedAt.getTime() <= now.getTime()
  );
}
