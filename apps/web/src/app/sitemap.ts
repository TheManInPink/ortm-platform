// Plan du site (/sitemap.xml) : toutes les pages publiques et tous les articles publiés.
// Il est mis en cache comme les pages, avec les mêmes étiquettes : une publication le met à jour.

// Type du plan attendu par Next.js.
import type { MetadataRoute } from 'next';
// Adresse publique du site.
import { siteUrl } from '../lib/api';
// Contenus publiés.
import { getSitemapData } from '../lib/data';

// Durée de vie du plan en cache, en secondes.
export const revalidate = 300;

// Fonction appelée par Next.js.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Adresse du site, sans barre finale.
  const base = siteUrl();
  // Articles, rubriques et régions publiés.
  const { articles, categories, regions } = await getSitemapData();
  return [
    // Pages fixes. L'accueil change plusieurs fois par jour.
    { url: `${base}/`, changeFrequency: 'hourly', priority: 1 },
    { url: `${base}/articles`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${base}/categories`, changeFrequency: 'weekly', priority: 0.5 },
    { url: `${base}/regions`, changeFrequency: 'weekly', priority: 0.5 },
    { url: `${base}/communiques`, changeFrequency: 'weekly', priority: 0.6 },
    // Rubriques et régions.
    ...categories.map((category) => ({
      url: `${base}/categories/${category.slug}`,
      changeFrequency: 'daily' as const,
      priority: 0.6,
    })),
    ...regions.map((region) => ({
      url: `${base}/regions/${region.slug}`,
      changeFrequency: 'daily' as const,
      priority: 0.6,
    })),
    // Articles, avec leur date de dernière modification.
    ...articles.map((article) => ({
      url: `${base}/articles/${article.slug}`,
      lastModified: article.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),
  ];
}
