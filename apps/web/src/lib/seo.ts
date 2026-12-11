// Données structurées (JSON-LD) lues par les moteurs de recherche.
// Le type NewsArticle de schema.org permet à Google d'afficher l'article dans ses actualités.

// Type de l'article, généré depuis la requête GraphQL.
import type { ArticleQuery } from '@ortm/api-client';

// Article complet.
type Article = ArticleQuery['article'];

// Champs Open Graph communs à toutes les pages. Next.js ne fusionne pas les objets imbriqués :
// une page qui donne son propre « openGraph » doit donc les reprendre, sinon ils disparaissent.
export const OPEN_GRAPH_BASE = { siteName: 'ORTM', locale: 'fr_FR' } as const;

// Titre des contenus absents : la page 404 s'affiche alors à la place de la page demandée.
export const NOT_FOUND_METADATA = { title: 'Page introuvable' } as const;

// Informations sur l'éditeur du site.
export interface PublisherInfo {
  // Adresse publique du site, sans barre finale.
  siteUrl: string;
  // Nom de l'éditeur.
  publisherName: string;
  // Logo réglé dans le back-office, ou null.
  logoUrl: string | null;
}

// Objet JSON-LD d'un article.
export function newsArticleJsonLd(article: Article, publisher: PublisherInfo) {
  // Adresse de la page.
  const url = `${publisher.siteUrl}/articles/${article.slug}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    // Page dont l'article est le sujet principal.
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    url,
    // Google coupe les titres trop longs : 110 caractères au plus.
    headline: article.title.slice(0, 110),
    description: article.excerpt || undefined,
    // Image principale, si l'article en a une.
    image: article.hero ? [article.hero.url] : undefined,
    // Dates au format ISO 8601.
    datePublished: article.publishedAt ?? undefined,
    dateModified: article.updatedAt,
    // Signature : une personne ou un service de la rédaction.
    author: article.byline
      ? { '@type': 'Person', name: article.byline }
      : { '@type': 'Organization', name: publisher.publisherName, url: publisher.siteUrl },
    // Éditeur.
    publisher: {
      '@type': 'Organization',
      name: publisher.publisherName,
      url: publisher.siteUrl,
      logo: publisher.logoUrl ? { '@type': 'ImageObject', url: publisher.logoUrl } : undefined,
    },
    // Rubriques.
    articleSection: article.categories.map((category) => category.name),
    // Lieu, quand l'article concerne une région.
    contentLocation: article.region ? { '@type': 'Place', name: article.region.name } : undefined,
    inLanguage: 'fr',
  };
}

// Transforme l'objet en texte à placer dans une balise script. Le caractère « < » est
// remplacé par son code : un titre contenant « </script> » ne peut pas fermer la balise et
// injecter du HTML (recommandation de la documentation de Next.js).
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
