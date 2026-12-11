// Fichier /robots.txt : ce que les moteurs de recherche peuvent explorer.

// Type attendu par Next.js.
import type { MetadataRoute } from 'next';
// Adresse du site et règle d'indexation.
import { indexingAllowed, siteUrl } from '../lib/api';

// Calculé à chaque demande : la même image Docker sert la démonstration (fermée aux moteurs)
// et la production (ouverte). Le fichier est minuscule, ce n'est pas un coût.
export const dynamic = 'force-dynamic';

// Fonction appelée par Next.js.
export default function robots(): MetadataRoute.Robots {
  // Démonstration ou poste local : rien n'est exploré.
  if (!indexingAllowed()) return { rules: { userAgent: '*', disallow: '/' } };
  // Production : tout est ouvert, sauf les routes techniques.
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/newsletter/'] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
