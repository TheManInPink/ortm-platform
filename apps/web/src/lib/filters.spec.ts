// Tests des filtres lus dans l'adresse et des adresses construites à partir d'eux.

// Éléments testés.
import {
  articlesHref,
  communiquesHref,
  hasArticleFilters,
  hasNewscastFilters,
  isCleanSearch,
  isDay,
  isSlug,
  newscastsHref,
  pagedHref,
  pageNumber,
  parseArticleFilters,
  parseCommuniqueFilters,
  parseNewscastFilters,
  parseProgramFilters,
  programsHref,
} from './filters';

// Filtres des articles.
describe('parseArticleFilters', () => {
  // Adresse vide : valeurs par défaut.
  it('donne les valeurs par défaut sans paramètre', () => {
    expect(parseArticleFilters({})).toEqual({
      q: undefined,
      categorie: undefined,
      region: undefined,
      tri: 'recent',
      page: 1,
    });
  });

  // Valeurs correctes, gardées telles quelles.
  it('lit une recherche complète', () => {
    expect(
      parseArticleFilters({
        q: '  budget   2027 ',
        categorie: 'economie',
        region: 'kayes',
        tri: 'titre',
        page: '3',
      }),
    ).toEqual({ q: 'budget 2027', categorie: 'economie', region: 'kayes', tri: 'titre', page: 3 });
  });

  // Valeurs fausses : on les ignore au lieu de faire échouer l'appel à l'API.
  it('ignore les valeurs refusées par l’API', () => {
    const filters = parseArticleFilters({
      q: 'a',
      categorie: '../admin',
      region: 'Kayes!',
      tri: 'aleatoire',
      page: '-4',
    });
    expect(filters).toEqual({
      q: undefined,
      categorie: undefined,
      region: undefined,
      tri: 'recent',
      page: 1,
    });
  });

  // La pertinence suit la recherche.
  it('trie par pertinence quand on cherche, jamais sans recherche', () => {
    expect(parseArticleFilters({ q: 'santé' }).tri).toBe('pertinence');
    expect(parseArticleFilters({ tri: 'pertinence' }).tri).toBe('recent');
  });

  // Paramètre répété : la première valeur compte.
  it('prend la première valeur d’un paramètre répété', () => {
    expect(parseArticleFilters({ categorie: ['sport', 'culture'] }).categorie).toBe('sport');
  });
});

// Numéros de page.
describe('pageNumber', () => {
  it('accepte de 1 à 1000 et remplace le reste par 1', () => {
    expect(pageNumber('2')).toBe(2);
    expect(pageNumber('1000')).toBe(1000);
    expect(pageNumber('1001')).toBe(1);
    expect(pageNumber('1.5')).toBe(1);
    expect(pageNumber(undefined)).toBe(1);
  });
});

// Identifiants d'URL.
describe('isSlug', () => {
  it('reconnaît la forme des identifiants de l’API', () => {
    expect(isSlug('district-de-bamako')).toBe(true);
    expect(isSlug('Bamako')).toBe(false);
    expect(isSlug('a--b')).toBe(false);
  });
});

// Adresses de la liste d'articles.
describe('articlesHref', () => {
  // Valeurs par défaut omises : une recherche n'a qu'une adresse.
  it('omet les valeurs par défaut', () => {
    expect(articlesHref({})).toBe('/articles');
    expect(articlesHref({ tri: 'recent', page: 1 })).toBe('/articles');
    expect(articlesHref({ q: 'eau', tri: 'pertinence' })).toBe('/articles?q=eau');
  });

  // Filtres et page conservés.
  it('garde les filtres et la page', () => {
    expect(articlesHref({ categorie: 'sport', tri: 'ancien', page: 2 })).toBe(
      '/articles?categorie=sport&tri=ancien&page=2',
    );
  });

  // Aller-retour : l'adresse produite redonne les mêmes filtres.
  it('redonne les mêmes filtres une fois relue', () => {
    const filters = parseArticleFilters({ q: 'école', region: 'mopti', tri: 'titre', page: '4' });
    const params = Object.fromEntries(new URLSearchParams(articlesHref(filters).split('?')[1]));
    expect(parseArticleFilters(params)).toEqual(filters);
  });
});

// Bouton de réinitialisation.
describe('hasArticleFilters', () => {
  it('est vrai dès qu’un filtre ou un tri est choisi', () => {
    expect(hasArticleFilters(parseArticleFilters({}))).toBe(false);
    expect(hasArticleFilters(parseArticleFilters({ page: '3' }))).toBe(false);
    expect(hasArticleFilters(parseArticleFilters({ region: 'gao' }))).toBe(true);
    expect(hasArticleFilters(parseArticleFilters({ tri: 'ancien' }))).toBe(true);
  });
});

// Adresse propre.
describe('isCleanSearch', () => {
  it('repère les champs vides et les paramètres inconnus', () => {
    expect(isCleanSearch({}, '/articles')).toBe(true);
    expect(isCleanSearch({ categorie: 'sport' }, '/articles?categorie=sport')).toBe(true);
    // Champs vides envoyés par le formulaire.
    expect(isCleanSearch({ q: '', categorie: 'sport' }, '/articles?categorie=sport')).toBe(false);
    // Paramètre inconnu.
    expect(isCleanSearch({ utm: 'x' }, '/articles')).toBe(false);
    // Paramètre répété.
    expect(isCleanSearch({ page: ['2', '3'] }, '/articles?page=2')).toBe(false);
  });
});

// Filtres des communiqués.
describe('communiqués', () => {
  it('lit le jour, le mois et l’année dans les bornes de l’API', () => {
    expect(parseCommuniqueFilters({ jour: '4', mois: '12', annee: '2026' })).toEqual({
      jour: 4,
      mois: 12,
      annee: 2026,
      page: 1,
    });
    expect(parseCommuniqueFilters({ jour: '32', mois: '0', annee: '1900' })).toEqual({
      jour: undefined,
      mois: undefined,
      annee: undefined,
      page: 1,
    });
  });

  it('construit l’adresse de la liste', () => {
    expect(communiquesHref({})).toBe('/communiques');
    expect(communiquesHref({ mois: 3, annee: 2026, page: 2 })).toBe(
      '/communiques?mois=3&annee=2026&page=2',
    );
  });
});

// Filtres des journaux télévisés.
describe('journaux', () => {
  // Jours qui existent vraiment.
  it('n’accepte que des jours réels', () => {
    expect(isDay('2026-12-10')).toBe(true);
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('2026-02-31')).toBe(false);
    expect(isDay('10/12/2026')).toBe(false);
  });

  // Chaîne, créneau et date nettoyés.
  it('lit la chaîne, le créneau et la date', () => {
    expect(
      parseNewscastFilters({ chaine: 'ortm1', creneau: 'jt-20h', date: '2026-12-10' }),
    ).toEqual({ chaine: 'ortm1', creneau: 'jt-20h', date: '2026-12-10', page: 1 });
    // Valeurs refusées par l'API : ignorées plutôt qu'une page d'erreur.
    expect(parseNewscastFilters({ chaine: 'ORTM 1!', date: '2026-13-01', page: '0' })).toEqual({
      chaine: undefined,
      creneau: undefined,
      date: undefined,
      page: 1,
    });
    expect(hasNewscastFilters({ page: 2 })).toBe(false);
    expect(hasNewscastFilters({ date: '2026-12-10', page: 1 })).toBe(true);
  });

  // Une seule adresse par recherche.
  it('construit l’adresse de la page des journaux', () => {
    expect(newscastsHref({})).toBe('/journaux');
    expect(newscastsHref({ date: '2026-12-10', creneau: 'jt-13h', page: 2 })).toBe(
      '/journaux?creneau=jt-13h&date=2026-12-10&page=2',
    );
  });
});

// Onglets des émissions et pagination simple.
describe('émissions', () => {
  it('lit l’onglet et construit son adresse', () => {
    expect(parseProgramFilters({ chaine: 'radiomali', page: '3' })).toEqual({
      chaine: 'radiomali',
      page: 3,
    });
    expect(programsHref({})).toBe('/emissions');
    expect(programsHref({ chaine: 'ortm2', page: 1 })).toBe('/emissions?chaine=ortm2');
    expect(pagedHref('/directs', 1)).toBe('/directs');
    expect(pagedHref('/directs', 4)).toBe('/directs?page=4');
  });
});
