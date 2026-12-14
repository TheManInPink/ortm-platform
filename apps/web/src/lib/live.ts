// Directs et replays vus par le site public.
// Un direct garde la même adresse toute sa vie : annoncé, en cours, terminé, puis replay. La
// page affiche ce qui correspond à son statut. Tant que le statut peut encore changer, elle se
// relit toute seule de temps en temps (voir components/live-refresher.tsx).

// Statuts d'un direct, partagés avec l'API.
import type { LiveStatus } from '@ortm/domain';

// Étiquette et couleurs de chaque statut public. Les couleurs viennent du thème de @ortm/ui,
// dont les contrastes sont vérifiés.
export const LIVE_BADGES: Record<LiveStatus, { label: string; className: string }> = {
  PLANIFIE: { label: 'À venir', className: 'bg-jaune-400 text-encre' },
  EN_TEST: { label: 'À venir', className: 'bg-jaune-400 text-encre' },
  EN_DIRECT: { label: 'En direct', className: 'bg-rouge-700 text-papier' },
  TERMINE: {
    label: 'Replay bientôt',
    className: 'border border-encre-douce/40 bg-fond text-encre',
  },
  REPLAY_DISPONIBLE: { label: 'Replay', className: 'bg-vert-700 text-papier' },
  REPLAY_INDISPONIBLE: {
    label: 'Replay',
    className: 'border border-encre-douce/40 bg-fond text-encre',
  },
  ANNULE: { label: 'Annulé', className: 'border border-encre-douce/40 bg-fond text-encre' },
};

// Statuts qui vont encore changer d'eux-mêmes : la page se relit pour les suivre.
// Un replay disponible ou indisponible ne bouge presque plus : inutile de relire la page.
const CHANGING: readonly LiveStatus[] = ['PLANIFIE', 'EN_TEST', 'EN_DIRECT', 'TERMINE'];

// La page d'un direct doit-elle se relire toute seule ?
export function isChanging(status: LiveStatus): boolean {
  return CHANGING.includes(status);
}

// Le direct a-t-il eu lieu ? Alors sa page est (ou sera) celle du replay.
export function isReplay(status: LiveStatus): boolean {
  return status === 'TERMINE' || status === 'REPLAY_DISPONIBLE' || status === 'REPLAY_INDISPONIBLE';
}

// Date et heure d'un direct, à l'heure de Bamako (UTC+0 toute l'année), par exemple
// « jeudi 10 décembre 2026 à 20:00 ». Le site vise d'abord le Mali : l'heure annoncée est celle
// de la diffusion, la même pour tous les visiteurs.
export function formatLiveTime(iso: string): string {
  const date = new Date(iso);
  // Jour en toutes lettres.
  const day = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Bamako',
  }).format(date);
  // Heure sur 24 heures.
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Bamako',
  }).format(date);
  return `${day} à ${time}`;
}

// Phrase de date d'un direct selon son statut : quand il commence, a commencé ou a fini.
export function liveTimeline(live: {
  status: LiveStatus;
  scheduledStartAt: string;
  startedAt?: string | null;
  endedAt?: string | null;
}): string {
  // Diffusion terminée : on donne son début, l'heure que le public connaît.
  if (isReplay(live.status))
    return `Diffusé le ${formatLiveTime(live.startedAt ?? live.endedAt ?? live.scheduledStartAt)}`;
  // En cours.
  if (live.status === 'EN_DIRECT')
    return `En direct depuis le ${formatLiveTime(live.startedAt ?? live.scheduledStartAt)}`;
  // Annoncé.
  return `Prévu le ${formatLiveTime(live.scheduledStartAt)}`;
}
