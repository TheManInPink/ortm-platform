// Rubrique Sport : les émissions sportives de toutes les chaînes, puis les derniers articles
// de la rubrique « Sport ».

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Composants.
import { ArticleGrid } from '../../components/article-card';
import { ProgramGrid } from '../../components/program-card';
import { container, linkClass, pageTitle, sectionTitle } from '../../components/styles';
// Données.
import { getSport } from '../../lib/data';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Titre et adresse canonique.
export const metadata: Metadata = {
  title: 'Sport',
  description: 'Les émissions sportives et l’actualité du sport à l’ORTM.',
  alternates: { canonical: '/sport' },
};

// Composant serveur.
export default async function SportPage() {
  // Émissions sportives et articles de sport.
  const { programs, articles } = await getSport();
  return (
    <div className={`${container} space-y-10 py-8`}>
      <h1 className={pageTitle}>Sport</h1>
      {/* Émissions. */}
      <section aria-labelledby="emissions-sport" className="space-y-4">
        <h2 id="emissions-sport" className={sectionTitle}>
          Émissions sportives
          <span className="font-normal text-encre-douce"> · {programs.total}</span>
        </h2>
        {programs.items.length > 0 ? (
          <ProgramGrid programs={programs.items} />
        ) : (
          <p>Aucune émission sportive pour l’instant.</p>
        )}
      </section>
      {/* Articles. */}
      <section aria-labelledby="articles-sport" className="space-y-4">
        <h2 id="articles-sport" className={sectionTitle}>
          Actualité du sport
        </h2>
        {articles.items.length > 0 ? (
          <>
            <ArticleGrid articles={articles.items} />
            <p>
              <Link href="/categories/sport" className={linkClass}>
                Tous les articles de sport
              </Link>
            </p>
          </>
        ) : (
          <p>Aucun article de sport pour l’instant.</p>
        )}
      </section>
    </div>
  );
}
