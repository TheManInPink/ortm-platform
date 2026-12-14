// Plan du site (/sitemap.xml) : toutes les pages publiques, les articles publiés, les émissions,
// les radios, les replays, les pages de la Direction et les derniers communiqués.
// Il est mis en cache comme les pages, avec les mêmes étiquettes : une publication le met à jour.

// Type du plan attendu par Next.js.
import type { MetadataRoute } from 'next';
// Adresse publique du site.
import { siteUrl } from '../lib/api';
// Contenus publiés.
import { getSitemapData } from '../lib/data';
// Rubriques de la Direction.
import { DIRECTION_SECTIONS, sectionHref } from '../lib/direction';

// Durée de vie du plan en cache, en secondes.
export const revalidate = 300;

// Fonction appelée par Next.js.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Adresse du site, sans barre finale.
  const base = siteUrl();
  // Articles, rubriques, régions, émissions, radios et replays publiés.
  const { articles, categories, regions, programs, radios, replays, communiques } =
    await getSitemapData();
  return [
    // Pages fixes. L'accueil change plusieurs fois par jour.
    { url: `${base}/`, changeFrequency: 'hourly', priority: 1 },
    { url: `${base}/articles`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${base}/categories`, changeFrequency: 'weekly', priority: 0.5 },
    { url: `${base}/regions`, changeFrequency: 'weekly', priority: 0.5 },
    { url: `${base}/communiques`, changeFrequency: 'weekly', priority: 0.6 },
    // Pages de l'audiovisuel.
    { url: `${base}/journaux`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/emissions`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${base}/directs`, changeFrequency: 'hourly', priority: 0.7 },
    { url: `${base}/radios`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${base}/sport`, changeFrequency: 'daily', priority: 0.6 },
    // Direction et ses trois rubriques.
    { url: `${base}/direction`, changeFrequency: 'weekly', priority: 0.5 },
    ...DIRECTION_SECTIONS.map((section) => ({
      url: `${base}${sectionHref(section)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    })),
    // Derniers communiqués du Conseil des ministres.
    ...communiques.map((communique) => ({
      url: `${base}/communiques/${communique.slug}`,
      lastModified: communique.sessionDate,
      changeFrequency: 'yearly' as const,
      priority: 0.5,
    })),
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
    // Radios, émissions et replays.
    ...radios.map((radio) => ({
      url: `${base}/radios/${radio.slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...programs.map((program) => ({
      url: `${base}/emissions/${program.slug}`,
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    })),
    ...replays.map((replay) => ({
      url: `${base}/directs/${replay.slug}`,
      lastModified: replay.endedAt ?? undefined,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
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
