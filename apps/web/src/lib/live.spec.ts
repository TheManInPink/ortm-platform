// Tests des règles d'affichage des directs.

// Fonctions testées.
import { formatLiveTime, isChanging, isReplay, liveTimeline } from './live';

describe('directs', () => {
  // La page se relit tant que le statut peut changer de lui-même.
  it('suit un direct annoncé, en cours ou en attente de replay', () => {
    expect(isChanging('PLANIFIE')).toBe(true);
    expect(isChanging('EN_DIRECT')).toBe(true);
    expect(isChanging('TERMINE')).toBe(true);
    expect(isChanging('REPLAY_DISPONIBLE')).toBe(false);
    expect(isChanging('REPLAY_INDISPONIBLE')).toBe(false);
  });

  // Après la fin, la page est celle du replay.
  it('reconnaît les statuts de replay', () => {
    expect(isReplay('TERMINE')).toBe(true);
    expect(isReplay('REPLAY_DISPONIBLE')).toBe(true);
    expect(isReplay('EN_DIRECT')).toBe(false);
  });

  // Heure de Bamako (UTC+0).
  it('écrit la date à l’heure de Bamako', () => {
    expect(formatLiveTime('2026-12-10T20:00:00.000Z')).toBe('jeudi 10 décembre 2026 à 20:00');
  });

  // La phrase de date suit le statut.
  it('dit quand le direct commence, a commencé ou a été diffusé', () => {
    const base = { scheduledStartAt: '2026-12-10T20:00:00.000Z' };
    expect(liveTimeline({ ...base, status: 'PLANIFIE' })).toBe(
      'Prévu le jeudi 10 décembre 2026 à 20:00',
    );
    expect(
      liveTimeline({ ...base, status: 'EN_DIRECT', startedAt: '2026-12-10T20:02:00.000Z' }),
    ).toBe('En direct depuis le jeudi 10 décembre 2026 à 20:02');
    expect(
      liveTimeline({
        ...base,
        status: 'REPLAY_DISPONIBLE',
        startedAt: '2026-12-10T20:02:00.000Z',
        endedAt: '2026-12-10T21:30:00.000Z',
      }),
    ).toBe('Diffusé le jeudi 10 décembre 2026 à 20:02');
  });
});
