// Liens de la barre de navigation du back-office, selon les droits de la personne connectée.
// Un lien n'apparaît que si la page qu'il ouvre est utilisable. L'API refuse de toute façon
// ce que le compte n'a pas le droit de faire : cacher le lien évite seulement une impasse.

// Vérification des permissions.
import { can, type Actor, type PermissionCode } from '@ortm/domain';

// Lien de la barre de navigation.
export interface WorkspaceLink {
  // Adresse de la page.
  href: string;
  // Texte du lien.
  label: string;
}

// Pages du back-office et permission qui les ouvre (aucune : ouverte à tous les comptes).
const PAGES: (WorkspaceLink & { permission?: PermissionCode })[] = [
  { href: '/', label: 'Tableau de bord' },
  { href: '/articles', label: 'Articles' },
  { href: '/directs', label: 'Directs', permission: 'live:create' },
  { href: '/communiques', label: 'Communiqués', permission: 'communique:manage' },
  { href: '/direction', label: 'Direction', permission: 'document:manage' },
  { href: '/comptes', label: 'Comptes', permission: 'user:read' },
  { href: '/redirections', label: 'Redirections', permission: 'redirect:manage' },
  { href: '/abonnes', label: 'Abonnés', permission: 'newsletter:manage' },
  { href: '/lettre', label: 'Lettre d’information', permission: 'newsletter:manage' },
  { href: '/taches', label: 'File de tâches', permission: 'jobs:manage' },
  { href: '/journal', label: 'Journal d’audit', permission: 'audit:read' },
  { href: '/reglages', label: 'Réglages', permission: 'settings:manage' },
  { href: '/compte', label: 'Mon compte' },
];

// Liens que cette personne peut suivre.
export function workspaceLinks(actor: Actor): WorkspaceLink[] {
  return PAGES.filter((page) => !page.permission || can(actor, page.permission)).map(
    ({ href, label }) => ({ href, label }),
  );
}

// Page du back-office d'un élément cité dans le journal d'audit, quand il en a une.
export function entityHref(entry: { entityType: string; entityId: string | null }): string | null {
  // Pas d'identifiant : pas de lien.
  if (!entry.entityId) return null;
  // Pages par type d'élément.
  const pages: Record<string, string> = {
    Article: '/articles',
    Communique: '/communiques',
    InstitutionalDocument: '/direction',
    LiveEvent: '/directs',
    User: '/comptes',
  };
  const base = pages[entry.entityType];
  return base ? `${base}/${entry.entityId}` : null;
}
