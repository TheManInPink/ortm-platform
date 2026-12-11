// Tests des données structurées NewsArticle.

// Type de l'article.
import type { ArticleQuery } from '@ortm/api-client';
// Éléments testés.
import { newsArticleJsonLd, serializeJsonLd } from './seo';

// Article de test.
const article: ArticleQuery['article'] = {
  id: 'a1',
  slug: 'budget-2027',
  title: 'Le budget 2027 adopté',
  excerpt: 'Le Conseil des ministres a adopté le projet de budget.',
  body: '<p>Texte</p>',
  byline: 'Awa Traoré',
  publishedAt: '2026-12-04T10:00:00.000Z',
  publishedLabel: '04 12, 2026',
  updatedAt: '2026-12-05T08:30:00.000Z',
  hero: { url: 'https://api.test/media/1', altText: 'Salle du Conseil', credit: 'ORTM' },
  categories: [{ slug: 'economie', name: 'Économie' }],
  region: { slug: 'district-de-bamako', name: 'District de Bamako' },
  related: [],
};

describe('JSON-LD', () => {
  // Contenu attendu par Google pour un article d'actualité.
  it('décrit l’article avec ses dates, son auteur et son éditeur', () => {
    const data = newsArticleJsonLd(article, {
      siteUrl: 'https://ortm.ml',
      publisherName: 'ORTM',
      logoUrl: 'https://api.test/logo',
    });
    expect(data).toMatchObject({
      '@type': 'NewsArticle',
      url: 'https://ortm.ml/articles/budget-2027',
      headline: 'Le budget 2027 adopté',
      datePublished: '2026-12-04T10:00:00.000Z',
      dateModified: '2026-12-05T08:30:00.000Z',
      image: ['https://api.test/media/1'],
      author: { '@type': 'Person', name: 'Awa Traoré' },
      publisher: { '@type': 'Organization', name: 'ORTM', logo: { url: 'https://api.test/logo' } },
    });
  });

  // Sans signature, l'éditeur est l'auteur.
  it('attribue l’article à l’ORTM quand il n’est pas signé', () => {
    const data = newsArticleJsonLd(
      { ...article, byline: '' },
      { siteUrl: 'https://ortm.ml', publisherName: 'ORTM', logoUrl: null },
    );
    expect(data.author).toEqual({ '@type': 'Organization', name: 'ORTM', url: 'https://ortm.ml' });
  });

  // Sécurité : un titre piégé ne ferme pas la balise script.
  it('échappe « < » pour ne jamais fermer la balise script', () => {
    const text = serializeJsonLd({ headline: '</script><script>alert(1)</script>' });
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual({ headline: '</script><script>alert(1)</script>' });
  });
});
