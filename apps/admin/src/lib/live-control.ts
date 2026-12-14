// Règles de la régie des directs : quelles commandes proposer, quand montrer la clé, et quand
// prévenir que le direct approche de la limite des 12 heures de YouTube. Ce sont des fonctions
// simples, sans React, testées à part.

// Machine à états et seuil d'alerte, partagés avec l'API.
import {
  canLiveTransition,
  isNearArchiveLimit,
  LIVE_MAX_DURATION_MS,
  type LiveStatus,
} from '@ortm/domain';

// Commandes de la régie, dans l'ordre d'affichage.
export const LIVE_COMMANDS = ['test', 'start', 'end', 'cancel'] as const;
// Une commande.
export type LiveCommand = (typeof LIVE_COMMANDS)[number];

// Statut visé par chaque commande (c'est lui qui décide si la commande est possible).
const TARGET: Record<LiveCommand, LiveStatus> = {
  test: 'EN_TEST',
  start: 'EN_DIRECT',
  end: 'TERMINE',
  cancel: 'ANNULE',
};

// Texte des boutons.
export const COMMAND_LABELS: Record<LiveCommand, string> = {
  test: 'Lancer le test privé',
  start: 'Démarrer le direct',
  end: 'Terminer le direct',
  cancel: 'Annuler le direct',
};

// Message affiché quand la commande a réussi.
export const COMMAND_DONE: Record<LiveCommand, string> = {
  test: 'Le test privé a commencé : vérifiez l’image sur YouTube Studio.',
  start: 'Le direct a commencé : il est visible sur le site.',
  end: 'Le direct est terminé. Le replay apparaîtra sur la même page du site.',
  cancel: 'Le direct est annulé.',
};

// Commandes possibles depuis un statut. Sans le droit d'opérer, aucune.
export function availableCommands(status: LiveStatus, canOperate: boolean): LiveCommand[] {
  // Personne qui peut seulement planifier.
  if (!canOperate) return [];
  // Commandes dont la transition est permise par la machine à états.
  return LIVE_COMMANDS.filter((command) => canLiveTransition(status, TARGET[command]));
}

// La clé de diffusion n'a de sens qu'avant et pendant le direct (l'API refuse ensuite).
export function canShowKey(status: LiveStatus, canOperate: boolean): boolean {
  return canOperate && (status === 'PLANIFIE' || status === 'EN_TEST' || status === 'EN_DIRECT');
}

// État qui peut encore changer : la régie relit alors la fiche régulièrement.
export function isActive(status: LiveStatus): boolean {
  return (
    status === 'PLANIFIE' || status === 'EN_TEST' || status === 'EN_DIRECT' || status === 'TERMINE'
  );
}

// Vrai si le direct dure depuis assez longtemps pour risquer de perdre le replay.
export function archiveAlert(
  live: { status: LiveStatus; startedAt: string | null },
  now: number,
): boolean {
  // Seul un direct en cours est concerné.
  if (live.status !== 'EN_DIRECT' || !live.startedAt) return false;
  // Même règle que l'API (11 h 30).
  return isNearArchiveLimit(new Date(live.startedAt), new Date(now));
}

// Durée écoulée depuis le début, par exemple « 2 h 05 » ou « 12 min ».
export function elapsed(startedAt: string, now: number): string {
  // Minutes entières écoulées (jamais négatives si les horloges diffèrent un peu).
  const minutes = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60_000));
  // Moins d'une heure.
  if (minutes < 60) return `${minutes} min`;
  // Heures et minutes.
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

// Seuil d'alerte écrit pour les messages (« 11 h 30 »).
export const ALERT_THRESHOLD = elapsed(new Date(0).toISOString(), LIVE_MAX_DURATION_MS);
