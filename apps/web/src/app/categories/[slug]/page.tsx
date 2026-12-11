// Page d'une rubrique : ses derniers articles, et un lien vers la liste complète filtrée.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { ArticleGrid } from '../../../components/article-card';
import { container, linkClass, pageTitle } from '../../../components/styles';
// Données.
import { getCategoryArticles } from '../../../lib/data';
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
interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

// Rubrique et articles, ou null si la rubrique n'existe pas.
async function load(slug: string) {
  // Adresse mal formée : inutile d'appeler l'API, la page n'existe pas.
  if (!isSlug(slug)) return null;
  const data = await getCategoryArticles(slug);
  const category = data.categories.find((item) => item.slug === slug);
  return category ? { category, articles: data.articles } : null;
}

// Titre et adresse canonique.
export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const found = await load((await params).slug);
  // Contenu absent : la page 404 s'affichera.
  if (!found) return NOT_FOUND_METADATA;
  return {
    title: found.category.name,
    description: `Les derniers articles de la rubrique ${found.category.name} sur le site de l’ORTM.`,
    alternates: { canonical: `/categories/${found.category.slug}` },
  };
}

// Composant serveur.
export default async function CategoryPage({ params }: CategoryPageProps) {
  const found = await load((await params).slug);
  // Rubrique inconnue ou désactivée.
  if (!found) notFound();
  const { category, articles } = found;
  return (
    <div className={`${container} space-y-6 py-8`}>
      <p className="text-sm">
        <Link href="/categories" className={linkClass}>
          Toutes les rubriques
        </Link>
      </p>
      <h1 className={pageTitle}>{category.name}</h1>
      {articles.items.length > 0 ? (
        <>
          <ArticleGrid articles={articles.items} headingLevel="h2" />
          {/* Plus d'articles que sur cette page : la liste complète, déjà filtrée. */}
          {articles.total > articles.items.length ? (
            <p>
              <Link href={articlesHref({ categorie: category.slug })} className={linkClass}>
                Voir les {articles.total} articles de la rubrique {category.name}
              </Link>
            </p>
          ) : null}
        </>
      ) : (
        <p>Aucun article n’est encore publié dans cette rubrique.</p>
      )}
    </div>
  );
}
