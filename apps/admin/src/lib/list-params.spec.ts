// Tests des filtres de liste dans l'adresse : valeurs vérifiées par le schéma de l'API, et
// adresses courtes et stables.

// Schémas de l'API.
import { adminCommuniqueQuerySchema } from '@ortm/domain';
// Éléments testés.
import { firstParam, isUuid, listHref, readParam } from './list-params';

// Champs du schéma des communiqués.
const shape = adminCommuniqueQuerySchema.shape;

describe('readParam', () => {
  // Valeur juste : convertie comme le ferait l'API.
  it('lit une valeur acceptée par l’API', () => {
    expect(readParam(shape.month, '12')).toBe(12);
    expect(readParam(shape.status, 'PUBLIE')).toBe('PUBLIE');
  });

  // Valeur fausse ou vide : ignorée, la page ne plante pas.
  it('ignore une valeur fausse ou vide', () => {
    expect(readParam(shape.month, '13')).toBeUndefined();
    expect(readParam(shape.status, 'PIRATE')).toBeUndefined();
    expect(readParam(shape.day, '')).toBeUndefined();
    expect(readParam(shape.day, undefined)).toBeUndefined();
  });

  // Paramètre répété : seule la première valeur compte.
  it('prend la première valeur d’un paramètre répété', () => {
    expect(firstParam(['3', '4'])).toBe('3');
    expect(readParam(shape.day, ['3', '4'])).toBe(3);
  });
});

describe('listHref', () => {
  // Valeurs vides et page 1 omises.
  it('omet les valeurs vides et la première page', () => {
    expect(listHref('/communiques', { mois: 12, jour: undefined, statut: '', page: 1 })).toBe(
      '/communiques?mois=12',
    );
    expect(listHref('/communiques', {})).toBe('/communiques');
  });

  // Les autres pages et les booléens.
  it('garde la page et écrit un booléen vrai « 1 »', () => {
    expect(listHref('/comptes', { q: 'awa', page: 2, mes: true })).toBe(
      '/comptes?q=awa&page=2&mes=1',
    );
  });
});

describe('isUuid', () => {
  // Identifiants bien et mal formés.
  it('reconnaît un identifiant UUID', () => {
    expect(isUuid('0193f5a4-0000-7000-8000-0000000000f1')).toBe(true);
    expect(isUuid('../../admin')).toBe(false);
  });
});
