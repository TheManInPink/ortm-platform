// Fichier /robots.txt du back-office : aucun robot n'est invité à parcourir les pages.
// Ce fichier ne suffit pas seul. Un moteur peut garder une adresse trouvée ailleurs, alors
// chaque page porte aussi « noindex » (layout.tsx) et chaque réponse l'en-tête X-Robots-Tag
// (next.config.ts).

// Type du résultat attendu par Next.js.
import type { MetadataRoute } from 'next';

// Next.js transforme cet objet en texte au moment de la compilation.
export default function robots(): MetadataRoute.Robots {
  // Tous les robots, et tout le site interdit.
  return { rules: { userAgent: '*', disallow: '/' } };
}
