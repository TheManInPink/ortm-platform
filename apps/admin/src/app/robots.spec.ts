// Le back-office ne doit jamais être indexé : on vérifie les trois protections.

// Métadonnées communes à toutes les pages.
import { metadata } from './layout';
// Contenu de /robots.txt.
import robots from './robots';

// Protections contre l'indexation.
describe('back-office jamais indexé', () => {
  // robots.txt.
  it('robots.txt interdit tout le site à tous les robots', () => {
    expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
  });

  // Balise meta de chaque page.
  it('chaque page porte « noindex, nofollow »', () => {
    expect(metadata.robots).toMatchObject({ index: false, follow: false, nocache: true });
  });

  // En-tête HTTP de chaque réponse, lu dans la vraie configuration de Next.js.
  it('chaque réponse porte l’en-tête X-Robots-Tag', async () => {
    // Configuration réelle du back-office.
    const { default: nextConfig } = await import('../../next.config');
    // Règles d'en-têtes.
    const rules = (await nextConfig.headers?.()) ?? [];
    // Une règle couvre toutes les adresses et contient X-Robots-Tag.
    const all = rules.find((rule) => rule.source === '/:path*');
    expect(all?.headers).toContainEqual({
      key: 'X-Robots-Tag',
      value: 'noindex, nofollow, noarchive',
    });
  });
});
