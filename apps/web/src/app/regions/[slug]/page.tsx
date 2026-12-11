// Page d'une région : ses derniers articles, et un lien vers la liste complète filtrée.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { ArticleGrid } from '../../../components/article-card';
import { container, linkClass, pageTitle } from '../../../components/styles';
// Données.
import { getRegionArticles } from '../../../lib/data';
// Adresse de la liste filtrée.
import { articlesHref, isSlug } from '../../../lib/filters';
// Titre de la page 404.
import { NOT_FOUND_METADATA } from '../../../lib/seo';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Aucune page construite pendant le build : chacune l'est à sa première visite.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

// Propriétés reçues de Next.js.
interface RegionPageProps {
  params: Promise<{ slug: string }>;
}

// Région et articles, ou null si la région n'existe pas.
async function load(slug: string) {
  // Adresse mal formée : inutile d'appeler l'API, la page n'existe pas.
  if (!isSlug(slug)) return null;
  const data = await getRegionArticles(slug);
  const region = data.regions.find((item) => item.slug === slug);
  return region ? { region, articles: data.articles } : null;
}

// Titre et adresse canonique.
export async function generateMetadata({ params }: RegionPageProps): Promise<Metadata> {
  const found = await load((await params).slug);
  // Contenu absent : la page 404 s'affichera.
  if (!found) return NOT_FOUND_METADATA;
  return {
    title: found.region.name,
    description: `L’actualité de ${found.region.name} sur le site de l’ORTM.`,
    alternates: { canonical: `/regions/${found.region.slug}` },
  };
}

// Composant serveur.
export default async function RegionPage({ params }: RegionPageProps) {
  const found = await load((await params).slug);
  // Région inconnue.
  if (!found) notFound();
  const { region, articles } = found;
  return (
    <div className={`${container} space-y-6 py-8`}>
      <p className="text-sm">
        <Link href="/regions" className={linkClass}>
          Toutes les régions
        </Link>
      </p>
      <h1 className={pageTitle}>{region.name}</h1>
      {region.capital ? <p className="text-encre-douce">Chef-lieu : {region.capital}</p> : null}
      {articles.items.length > 0 ? (
        <>
          <ArticleGrid articles={articles.items} headingLevel="h2" />
          {/* Plus d'articles que sur cette page : la liste complète, déjà filtrée. */}
          {articles.total > articles.items.length ? (
            <p>
              <Link href={articlesHref({ region: region.slug })} className={linkClass}>
                Voir les {articles.total} articles sur {region.name}
              </Link>
            </p>
          ) : null}
        </>
      ) : (
        <p>Aucun article n’est encore publié pour cette région.</p>
      )}
    </div>
  );
}
