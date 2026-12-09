// Tests de proxy.ts : identifiant de corrélation et adresses concernées.

// Requête Next.js construite à la main.
import { NextRequest } from 'next/server';
// Outil de Next.js qui dit si le proxy s'exécute pour une adresse.
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
// Élément testé.
import { config, proxy } from './proxy';

// Format d'un UUID, comme ceux produits par crypto.randomUUID().
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Identifiant de corrélation.
describe('proxy : identifiant de requête', () => {
  // Cas normal.
  it('ajoute un identifiant à la réponse et le transmet à la page', () => {
    // Visite de la page d'accueil.
    const response = proxy(new NextRequest('http://localhost:3001/'));
    // Le navigateur reçoit un identifiant au bon format.
    const id = response.headers.get('x-request-id');
    expect(id).toMatch(UUID);
    // Next.js transmet à la page les en-têtes modifiés de la requête.
    expect(response.headers.get('x-middleware-request-x-request-id')).toBe(id);
  });

  // Cas refusé.
  it('ignore l’identifiant envoyé par le navigateur', () => {
    // Le navigateur essaie d'imposer sa propre valeur.
    const request = new NextRequest('http://localhost:3001/', {
      headers: { 'x-request-id': 'valeur-choisie-par-le-navigateur' },
    });
    // On en crée un nouveau à la place.
    expect(proxy(request).headers.get('x-request-id')).toMatch(UUID);
  });

  // Deux visites ne partagent jamais le même identifiant.
  it('crée un identifiant différent à chaque requête', () => {
    // Deux visites successives.
    const first = proxy(new NextRequest('http://localhost:3001/')).headers.get('x-request-id');
    const second = proxy(new NextRequest('http://localhost:3001/')).headers.get('x-request-id');
    // Valeurs distinctes.
    expect(first).not.toBe(second);
  });
});

// Adresses concernées.
describe('proxy : adresses concernées', () => {
  // Les pages passent par le proxy.
  it('s’exécute pour les pages', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/' })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, url: '/articles/un-titre' })).toBe(true);
  });

  // Les fichiers statiques n'en ont pas besoin.
  it('ne s’exécute pas pour les fichiers statiques', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/_next/static/chunks/app.js' })).toBe(
      false,
    );
    expect(unstable_doesMiddlewareMatch({ config, url: '/icon.svg' })).toBe(false);
  });
});
