// Tests des liens du back-office : chaque page n'apparaît que pour qui peut l'utiliser, et le
// journal d'audit renvoie vers la page de l'élément concerné quand elle existe.

// Profils de test.
import { meOf } from '../../test/fixtures';
// Acteur.
import { toActor } from './labels';
// Éléments testés.
import { entityHref, workspaceLinks } from './navigation';

// Adresses des liens d'un rôle.
function hrefsOf(role: Parameters<typeof meOf>[0]) {
  return workspaceLinks(toActor(meOf(role))).map((link) => link.href);
}

describe('workspaceLinks', () => {
  // Un journaliste ne voit que ses outils.
  it('ne montre au journaliste ni les comptes, ni les réglages, ni le journal', () => {
    expect(hrefsOf('JOURNALISTE')).toEqual(['/', '/articles', '/compte']);
  });

  // L'éditeur gère les communiqués et les directs, pas la Direction ni le site.
  it('montre à l’éditeur les communiqués mais pas la Direction', () => {
    const hrefs = hrefsOf('EDITEUR');
    expect(hrefs).toContain('/communiques');
    expect(hrefs).toContain('/directs');
    expect(hrefs).not.toContain('/direction');
    expect(hrefs).not.toContain('/reglages');
    expect(hrefs).not.toContain('/comptes');
  });

  // L'administrateur voit tout le back-office.
  it('montre toutes les pages à l’administrateur', () => {
    expect(hrefsOf('ADMIN')).toEqual([
      '/',
      '/articles',
      '/directs',
      '/communiques',
      '/direction',
      '/comptes',
      '/redirections',
      '/abonnes',
      '/lettre',
      '/taches',
      '/journal',
      '/reglages',
      '/compte',
    ]);
  });

  // Une permission individuelle suffit à faire apparaître une page.
  it('suit les permissions individuelles', () => {
    const actor = toActor(meOf('PERSONNEL', { permissions: ['audit:read'] }));
    expect(workspaceLinks(actor).map((link) => link.href)).toContain('/journal');
  });
});

describe('entityHref', () => {
  // Éléments qui ont une page dans le back-office.
  it('renvoie la page d’un compte, d’un document ou d’un communiqué', () => {
    expect(entityHref({ entityType: 'User', entityId: 'abc' })).toBe('/comptes/abc');
    expect(entityHref({ entityType: 'InstitutionalDocument', entityId: 'abc' })).toBe(
      '/direction/abc',
    );
    expect(entityHref({ entityType: 'Communique', entityId: 'abc' })).toBe('/communiques/abc');
  });

  // Pas de page, ou pas d'identifiant : pas de lien.
  it('ne fait pas de lien sans page ou sans identifiant', () => {
    expect(entityHref({ entityType: 'Setting', entityId: 'site.name' })).toBeNull();
    expect(entityHref({ entityType: 'User', entityId: null })).toBeNull();
  });
});
