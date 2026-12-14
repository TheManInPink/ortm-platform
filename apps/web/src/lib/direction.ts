// Rubriques de la Direction et mises en forme de leurs documents.
// L'API connaît trois types de documents (APPEL_OFFRES, TARIF, BIOGRAPHIE_DG). Le site en fait
// trois rubriques, chacune avec son adresse lisible : /direction/appels-d-offres...

// Types de documents, partagés avec l'API.
import type { DOCUMENT_TYPES } from '@ortm/domain';

// Type d'un document de la Direction.
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// Une rubrique de la Direction.
export interface DirectionSection {
  // Fin de l'adresse de la rubrique.
  slug: string;
  // Type de document de l'API.
  type: DocumentType;
  // Titre de la rubrique.
  title: string;
  // Nom d'un document de ce type, affiché en haut de sa carte.
  label: string;
  // Phrase d'introduction.
  intro: string;
}

// Les trois rubriques, dans l'ordre de la page d'accueil de la Direction.
export const DIRECTION_SECTIONS: DirectionSection[] = [
  {
    slug: 'appels-d-offres',
    type: 'APPEL_OFFRES',
    title: 'Appels d’offres',
    label: 'Appel d’offres',
    intro:
      'Les appels d’offres de l’ORTM, avec leur date limite de dépôt et le dossier à télécharger.',
  },
  {
    slug: 'tarifs',
    type: 'TARIF',
    title: 'Tarifs',
    label: 'Tarifs',
    intro: 'Les grilles tarifaires de l’ORTM : publicité, communiqués, couverture d’événements.',
  },
  {
    slug: 'anciens-directeurs-generaux',
    type: 'BIOGRAPHIE_DG',
    title: 'Anciens directeurs généraux',
    label: 'Biographie',
    intro: 'Les femmes et les hommes qui ont dirigé l’ORTM, et leur parcours.',
  },
];

// Rubrique d'une adresse, ou undefined si l'adresse ne correspond à aucune.
export function sectionBySlug(slug: string): DirectionSection | undefined {
  return DIRECTION_SECTIONS.find((section) => section.slug === slug);
}

// Rubrique d'un type de document (il y en a toujours une).
export function sectionByType(type: string): DirectionSection | undefined {
  return DIRECTION_SECTIONS.find((section) => section.type === type);
}

// Adresse d'une rubrique, avec le numéro de page s'il n'est pas le premier.
export function sectionHref(section: DirectionSection, page = 1): string {
  const path = `/direction/${section.slug}`;
  return page > 1 ? `${path}?page=${page}` : path;
}

// Date et heure lisibles à Bamako, par exemple « 31 décembre 2026 à 17:00 ». Bamako est à UTC+0
// toute l'année, mais on donne quand même le fuseau : le serveur peut être réglé autrement.
export function formatDeadline(iso: string): string {
  const date = new Date(iso);
  // Jour en toutes lettres.
  const day = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'Africa/Bamako',
  }).format(date);
  // Heure sur 24 heures.
  const time = new Intl.DateTimeFormat('fr-FR', {
    timeStyle: 'short',
    timeZone: 'Africa/Bamako',
  }).format(date);
  return `${day} à ${time}`;
}

// Date seule, par exemple « 4 décembre 2026 ».
export function formatPublished(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'Africa/Bamako',
  }).format(new Date(iso));
}

// Un appel d'offres est-il encore ouvert ? null s'il n'a pas de date limite.
export function isOpen(deadlineAt: string | null, now: Date): boolean | null {
  // Pas de date limite : on ne dit rien.
  if (!deadlineAt) return null;
  // Ouvert jusqu'à la date limite comprise.
  return new Date(deadlineAt).getTime() >= now.getTime();
}
