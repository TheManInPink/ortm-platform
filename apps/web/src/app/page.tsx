// Page d'accueil : le héros (directs, journaux du jour, articles à la une), puis les derniers
// articles. La page est mise en cache (ISR) et reconstruite au plus tard toutes les minutes,
// ou tout de suite quand l'API annonce une publication.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Cartes d'articles et héros.
import { ArticleGrid } from '../components/article-card';
import { HomeHero } from '../components/home-hero';
// Styles.
import { container, linkClass, sectionTitle } from '../components/styles';
// Données de l'accueil.
import { getHome } from '../lib/data';
// Champs Open Graph communs.
import { OPEN_GRAPH_BASE } from '../lib/seo';

// Durée de vie de la page en cache, en secondes (même valeur que REVALIDATE_HOME : Next.js
// exige ici un nombre écrit en toutes lettres).
export const revalidate = 60;

// Adresse canonique de l'accueil. Le titre par défaut de la mise en page est gardé.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { ...OPEN_GRAPH_BASE, type: 'website', url: '/' },
};

// Composant serveur.
export default async function HomePage() {
  // Données de l'accueil (vides pendant un build sans API).
  const { home } = await getHome();
  return (
    <div className={`${container} space-y-12 py-8`}>
      {/* Titre de la page, pour les lecteurs d'écran : le logo joue ce rôle à l'écran. */}
      <h1 className="sr-only">ORTM, actualités de l’Office de Radio et Télévision du Mali</h1>
      <HomeHero items={home.hero} today={home.today} />
      {/* Derniers articles publiés. */}
      <section aria-labelledby="derniers-articles" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="derniers-articles" className={sectionTitle}>
            Derniers articles
          </h2>
          <Link href="/articles" className={linkClass}>
            Tous les articles
          </Link>
        </div>
        {home.latestArticles.length > 0 ? (
          <ArticleGrid articles={home.latestArticles} />
        ) : (
          <p>Les articles arrivent bientôt. Revenez dans quelques instants.</p>
        )}
      </section>
    </div>
  );
}
