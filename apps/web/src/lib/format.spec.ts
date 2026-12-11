// Tests des petites mises en forme en français.

// Éléments testés.
import { fileKind, formatDay, formatSize, monthName } from './format';

describe('mises en forme', () => {
  // Dates de calendrier.
  it('écrit une date en toutes lettres sans dépendre du fuseau', () => {
    expect(formatDay('2026-12-04')).toBe('4 décembre 2026');
    expect(formatDay('2027-01-31')).toBe('31 janvier 2027');
    // Texte inattendu : rendu tel quel.
    expect(formatDay('demain')).toBe('demain');
  });

  // Mois.
  it('nomme les mois de 1 à 12', () => {
    expect(monthName(1)).toBe('janvier');
    expect(monthName(8)).toBe('août');
    expect(monthName(13)).toBe('');
  });

  // Poids des fichiers.
  it('annonce le poids d’un fichier', () => {
    expect(formatSize(800)).toBe('800 octets');
    expect(formatSize(245 * 1024)).toBe('245 Ko');
    expect(formatSize(1.25 * 1024 * 1024)).toBe('1,3 Mo');
  });

  // Types de fichiers.
  it('nomme le type d’un fichier', () => {
    expect(fileKind('application/pdf')).toBe('PDF');
    expect(
      fileKind('application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    ).toBe('document Word');
    expect(fileKind('image/png')).toBe('fichier');
  });
});
