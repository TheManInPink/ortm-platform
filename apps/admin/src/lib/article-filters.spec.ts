// @vitest-environment node
// Tests des filtres de la liste des articles : lecture de l'adresse, paramètres de l'API et
// liens de pagination.

// Éléments testés.
import { filtersHref, readFilters, toApiQuery } from './article-filters';

describe('filtres de la liste des articles', () => {
  // Valeurs correctes.
  it('lit les filtres de l’adresse', () => {
    const filters = readFilters({
      q: 'crue',
      statut: 'EN_RELECTURE',
      mes: '1',
      tri: 'titre',
      page: '2',
    });
    expect(filters).toEqual({
      q: 'crue',
      statut: 'EN_RELECTURE',
      mes: true,
      tri: 'titre',
      page: 2,
    });
  });

  // Valeurs fausses : ignorées, sans erreur.
  it('ignore les valeurs invalides', () => {
    const filters = readFilters({ q: 'a', statut: 'INCONNU', tri: 'hasard', page: '-3' });
    expect(filters).toEqual({ q: '', statut: '', mes: false, tri: 'modifie', page: 1 });
  });

  // Paramètre répété : première valeur.
  it('garde la première valeur d’un paramètre répété', () => {
    expect(readFilters({ statut: ['PUBLIE', 'ARCHIVE'] }).statut).toBe('PUBLIE');
  });

  // Paramètres envoyés à l'API.
  it('traduit les filtres pour l’API', () => {
    const query = toApiQuery(readFilters({ statut: 'PUBLIE', mes: '1' }));
    expect(query).toEqual({
      q: undefined,
      status: 'PUBLIE',
      mine: 'true',
      sort: 'modifie',
      page: 1,
      pageSize: 20,
    });
  });

  // Liens de pagination : seules les valeurs utiles apparaissent.
  it('construit les liens de pagination', () => {
    const filters = readFilters({ q: 'crue', statut: 'PUBLIE' });
    expect(filtersHref(filters, 2)).toBe('/articles?q=crue&statut=PUBLIE&page=2');
    expect(filtersHref(readFilters({}), 1)).toBe('/articles');
  });
});
