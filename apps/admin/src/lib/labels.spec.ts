// Tests de la mise en forme des dates, des poids de fichier et des permissions datées.

// Outils de test.
import { describe, expect, it } from 'vitest';
// Fonctions testées.
import { formatDay, formatSize, grantLabel } from './labels';

describe('formatDay', () => {
  // Un jour seul reste le même jour, quel que soit le fuseau de la machine.
  it('écrit un jour de calendrier en français', () => {
    expect(formatDay('2026-12-04')).toBe('4 déc. 2026');
  });
});

describe('formatSize', () => {
  // Petits fichiers en octets, puis en kilo-octets arrondis.
  it('écrit les octets et les kilo-octets', () => {
    expect(formatSize(800)).toBe('800 octets');
    expect(formatSize(512 * 1024)).toBe('512 Ko');
  });

  // Une décimale au plus, avec une virgule, et aucune décimale inutile.
  it('écrit les méga-octets à la française', () => {
    expect(formatSize(1.5 * 1024 * 1024)).toBe('1,5 Mo');
    expect(formatSize(20 * 1024 * 1024)).toBe('20 Mo');
  });
});

describe('grantLabel', () => {
  // Sans date de fin : seulement le nom de la permission.
  it('nomme une permission sans date de fin', () => {
    expect(grantLabel({ permissionCode: 'audit:read', expiresAt: null })).toBe(
      'Consulter le journal d’audit',
    );
  });

  // L'API renvoie une date complète (fin de journée en UTC), pas un jour seul. Le parcours
  // Playwright a trouvé ce cas : la fiche du compte plantait sur une « date invalide ».
  it('lit la date complète renvoyée par l’API', () => {
    expect(
      grantLabel({ permissionCode: 'document:manage', expiresAt: '2027-12-31T23:59:59.000Z' }),
    ).toBe('Gérer les documents de la Direction (jusqu’au 31 déc. 2027)');
  });
});
