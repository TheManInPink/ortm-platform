// Tests des rubriques de la Direction et des dates de leurs documents.

// Fonctions testées.
import {
  DIRECTION_SECTIONS,
  formatDeadline,
  formatPublished,
  isOpen,
  sectionBySlug,
  sectionByType,
  sectionHref,
} from './direction';

describe('rubriques de la Direction', () => {
  it('relie chaque adresse à un type de document de l’API, et inversement', () => {
    // Les trois types de l'API ont chacun leur rubrique.
    expect(DIRECTION_SECTIONS.map((section) => section.type)).toEqual([
      'APPEL_OFFRES',
      'TARIF',
      'BIOGRAPHIE_DG',
    ]);
    expect(sectionBySlug('tarifs')?.type).toBe('TARIF');
    expect(sectionByType('BIOGRAPHIE_DG')?.slug).toBe('anciens-directeurs-generaux');
    // Une adresse inconnue ne donne rien (la page répond alors 404).
    expect(sectionBySlug('resultats-bac')).toBeUndefined();
  });

  it('n’ajoute le numéro de page à l’adresse qu’à partir de la deuxième', () => {
    // Rubrique des appels d'offres, cherchée par son type.
    const tenders = sectionByType('APPEL_OFFRES');
    if (!tenders) throw new Error('APPEL_OFFRES');
    expect(sectionHref(tenders)).toBe('/direction/appels-d-offres');
    expect(sectionHref(tenders, 1)).toBe('/direction/appels-d-offres');
    expect(sectionHref(tenders, 3)).toBe('/direction/appels-d-offres?page=3');
  });
});

describe('dates des documents', () => {
  it('écrit la date limite en français, à l’heure de Bamako', () => {
    // Bamako est à UTC+0 : 17 h UTC reste 17 h.
    expect(formatDeadline('2026-12-31T17:00:00.000Z')).toBe('31 décembre 2026 à 17:00');
    expect(formatPublished('2026-12-04T08:30:00.000Z')).toBe('4 décembre 2026');
  });

  it('dit si un appel d’offres est encore ouvert, jusqu’à la date limite comprise', () => {
    const now = new Date('2026-12-10T12:00:00.000Z');
    // Date limite à venir, atteinte à la seconde près, ou passée.
    expect(isOpen('2026-12-31T17:00:00.000Z', now)).toBe(true);
    expect(isOpen('2026-12-10T12:00:00.000Z', now)).toBe(true);
    expect(isOpen('2026-12-01T17:00:00.000Z', now)).toBe(false);
    // Sans date limite (tarifs, biographies), on ne dit rien.
    expect(isOpen(null, now)).toBeNull();
  });
});
