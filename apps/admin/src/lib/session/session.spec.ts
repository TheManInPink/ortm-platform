// @vitest-environment node
// Tests des règles de la session : adresse de retour, expiration du jeton d'accès, jeton
// anti-CSRF et adresse IP du visiteur.

// Outils communs des tests.
import { accessToken } from '../../../test/fixtures';
// Éléments testés.
import { isAccessFresh, isCsrfToken, newCsrfToken, safeNext, sameToken } from './session';
import { clientIp } from './upstream';

describe('safeNext', () => {
  // Chemins du back-office acceptés.
  it('accepte un chemin du back-office', () => {
    expect(safeNext('/articles?statut=BROUILLON')).toBe('/articles?statut=BROUILLON');
    expect(safeNext('/compte')).toBe('/compte');
  });

  // Tout le reste renvoie au tableau de bord (pas de redirection ouverte).
  it.each([
    'https://site-pirate.example',
    '//site-pirate.example',
    '/\\site-pirate.example',
    'javascript:alert(1)',
    '/connexion?suite=/',
    '/ avec espace',
    '',
    null,
  ])('refuse %s', (value) => {
    expect(safeNext(value)).toBe('/');
  });
});

describe('isAccessFresh', () => {
  // Jeton encore bon plus de 30 secondes.
  it('accepte un jeton qui a encore du temps', () => {
    expect(isAccessFresh(accessToken(600))).toBe(true);
  });

  // Jeton expiré, presque expiré, absent ou illisible.
  it('refuse un jeton expiré, bientôt expiré ou illisible', () => {
    expect(isAccessFresh(accessToken(-1))).toBe(false);
    expect(isAccessFresh(accessToken(20))).toBe(false);
    expect(isAccessFresh(undefined)).toBe(false);
    expect(isAccessFresh('pas-un-jwt')).toBe(false);
    expect(isAccessFresh('a.!!!.c')).toBe(false);
  });
});

describe('jeton anti-CSRF', () => {
  // Forme et hasard.
  it('crée des jetons de 43 caractères, tous différents', () => {
    const first = newCsrfToken();
    expect(isCsrfToken(first)).toBe(true);
    expect(newCsrfToken()).not.toBe(first);
  });

  // Comparaison.
  it('compare deux jetons', () => {
    const token = newCsrfToken();
    expect(sameToken(token, token)).toBe(true);
    expect(sameToken(token, newCsrfToken())).toBe(false);
    expect(sameToken(token, token.slice(1))).toBe(false);
  });
});

describe('clientIp', () => {
  // Dernière adresse de la liste, ajoutée par le proxy le plus proche.
  it('prend la dernière adresse de x-forwarded-for', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '10.0.0.1, 203.0.113.7' }))).toBe(
      '203.0.113.7',
    );
  });

  // Valeur fantaisiste refusée.
  it('refuse une valeur qui n’est pas une adresse', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '<script>' }))).toBeNull();
    expect(clientIp(new Headers())).toBeNull();
  });
});
