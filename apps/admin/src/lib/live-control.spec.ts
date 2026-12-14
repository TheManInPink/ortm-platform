// Tests des règles de la régie : commandes proposées, clé, suivi et alerte des 12 heures.

// Fonctions testées.
import {
  ALERT_THRESHOLD,
  archiveAlert,
  availableCommands,
  canShowKey,
  elapsed,
  isActive,
} from './live-control';

// Une heure en millisecondes.
const HOUR = 60 * 60 * 1000;

describe('régie des directs', () => {
  // Commandes selon le statut, comme la machine à états de l'API.
  it('propose les commandes permises par le statut', () => {
    expect(availableCommands('PLANIFIE', true)).toEqual(['test', 'start', 'cancel']);
    expect(availableCommands('EN_TEST', true)).toEqual(['start', 'cancel']);
    expect(availableCommands('EN_DIRECT', true)).toEqual(['end']);
    expect(availableCommands('TERMINE', true)).toEqual([]);
    expect(availableCommands('ANNULE', true)).toEqual([]);
  });

  // Sans live:operate, on peut planifier et suivre, pas opérer.
  it('ne propose rien sans le droit d’opérer', () => {
    expect(availableCommands('PLANIFIE', false)).toEqual([]);
    expect(canShowKey('PLANIFIE', false)).toBe(false);
  });

  // La clé ne sert qu'avant et pendant le direct.
  it('montre la clé seulement avant et pendant le direct', () => {
    expect(canShowKey('PLANIFIE', true)).toBe(true);
    expect(canShowKey('EN_DIRECT', true)).toBe(true);
    expect(canShowKey('TERMINE', true)).toBe(false);
  });

  // Suivi automatique tant que l'état peut changer.
  it('suit le direct jusqu’au replay', () => {
    expect(isActive('EN_DIRECT')).toBe(true);
    expect(isActive('TERMINE')).toBe(true);
    expect(isActive('REPLAY_DISPONIBLE')).toBe(false);
    expect(isActive('ANNULE')).toBe(false);
  });

  // Alerte à 11 h 30 de direct, comme l'API.
  it('prévient quand le direct approche de 12 heures', () => {
    const startedAt = '2026-12-10T08:00:00.000Z';
    const start = new Date(startedAt).getTime();
    expect(archiveAlert({ status: 'EN_DIRECT', startedAt }, start + 11 * HOUR)).toBe(false);
    expect(archiveAlert({ status: 'EN_DIRECT', startedAt }, start + 11.5 * HOUR)).toBe(true);
    // Un direct terminé n'est plus concerné.
    expect(archiveAlert({ status: 'TERMINE', startedAt }, start + 13 * HOUR)).toBe(false);
    expect(ALERT_THRESHOLD).toBe('11 h 30');
  });

  // Durées lisibles.
  it('écrit la durée du direct', () => {
    const startedAt = '2026-12-10T08:00:00.000Z';
    const start = new Date(startedAt).getTime();
    expect(elapsed(startedAt, start + 12 * 60_000)).toBe('12 min');
    expect(elapsed(startedAt, start + 2 * HOUR + 5 * 60_000)).toBe('2 h 05');
    // Horloges un peu décalées : jamais de durée négative.
    expect(elapsed(startedAt, start - 60_000)).toBe('0 min');
  });
});
