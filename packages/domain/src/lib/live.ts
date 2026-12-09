// Cycle de vie d'un direct YouTube, volontairement distinct du cycle éditorial des articles.
// PLANIFIE → EN_TEST → EN_DIRECT → TERMINE → REPLAY_DISPONIBLE (ou ANNULE / REPLAY_INDISPONIBLE).

// Statuts possibles d'un direct.
export const LIVE_STATUSES = [
  // Annoncé, rien n'est encore diffusé.
  'PLANIFIE',
  // Le flux arrive chez YouTube mais reste invisible du public.
  'EN_TEST',
  // Diffusion publique.
  'EN_DIRECT',
  // Diffusion arrêtée, YouTube prépare l'archive.
  'TERMINE',
  // L'archive est lisible sur le site.
  'REPLAY_DISPONIBLE',
  // L'archive a été supprimée ou rendue privée chez YouTube : une alerte est levée.
  'REPLAY_INDISPONIBLE',
  // Abandonné avant diffusion.
  'ANNULE',
] as const;

// Type représentant un statut de direct.
export type LiveStatus = (typeof LIVE_STATUSES)[number];

// Transitions permises : toute autre est refusée.
export const LIVE_TRANSITIONS: Record<LiveStatus, readonly LiveStatus[]> = {
  // Un direct planifié peut être testé, lancé directement ou annulé.
  PLANIFIE: ['EN_TEST', 'EN_DIRECT', 'ANNULE'],
  // Un test peut devenir public ou être annulé.
  EN_TEST: ['EN_DIRECT', 'ANNULE'],
  // Un direct public ne peut que se terminer : il ne peut donc jamais disparaître du site.
  EN_DIRECT: ['TERMINE'],
  // La fin mène obligatoirement à un constat sur le replay.
  TERMINE: ['REPLAY_DISPONIBLE', 'REPLAY_INDISPONIBLE'],
  // Un replay peut devenir indisponible plus tard.
  REPLAY_DISPONIBLE: ['REPLAY_INDISPONIBLE'],
  // Il peut être rétabli.
  REPLAY_INDISPONIBLE: ['REPLAY_DISPONIBLE'],
  // État final.
  ANNULE: [],
};

// Indique si le passage d'un statut à un autre est permis.
export function canLiveTransition(from: LiveStatus, to: LiveStatus): boolean {
  // Recherche dans la table.
  return LIVE_TRANSITIONS[from].includes(to);
}

// Statuts affichés publiquement ; l'annulation et les tests restent internes.
export const PUBLIC_LIVE_STATUSES: readonly LiveStatus[] = [
  // Annonce.
  'PLANIFIE',
  // Direct en cours.
  'EN_DIRECT',
  // Replay en préparation.
  'TERMINE',
  // Replay prêt.
  'REPLAY_DISPONIBLE',
  // Replay momentanément illisible : la page reste consultable, avec un message.
  'REPLAY_INDISPONIBLE',
];

// Statuts alimentant la page « Replays » : un direct terminé y figure dès sa fin.
export const REPLAY_STATUSES: readonly LiveStatus[] = [
  // « Replay en cours de préparation ».
  'TERMINE',
  // Replay lisible.
  'REPLAY_DISPONIBLE',
  // Replay à rétablir : il n'est jamais retiré de la liste.
  'REPLAY_INDISPONIBLE',
];

// YouTube n'archive automatiquement que les directs de moins de 12 heures :
// au-delà de ce seuil d'alerte (11 h 30) l'archive, donc le replay obligatoire, est menacée.
export const LIVE_MAX_DURATION_MS = 11.5 * 60 * 60 * 1000;

// Indique si un direct en cours approche de la limite d'archivage.
export function isNearArchiveLimit(startedAt: Date, now: Date): boolean {
  // Compare la durée écoulée au seuil d'alerte.
  return now.getTime() - startedAt.getTime() >= LIVE_MAX_DURATION_MS;
}
