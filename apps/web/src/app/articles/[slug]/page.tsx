// Page d'un article : titre, image, texte, rubriques et articles liés.
// Aucune page n'est construite d'avance : chacune l'est à sa première visite, puis gardée en
// cache (ISR) jusqu'à la prochaine publication annoncée par l'API, ou cinq minutes au plus.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { ArticleGrid } from '../../../components/article-card';
import { container, linkClass, sectionTitle } from '../../../components/styles';
// Adresse du site.
import { siteUrl } from '../../../lib/api';
// Données.
import { getArticle, getLayout } from '../../../lib/data';
// Données structurées pour les moteurs de recherche.
import {
  NOT_FOUND_METADATA,
  newsArticleJsonLd,
  OPEN_GRAPH_BASE,
  serializeJsonLd,
} from '../../../lib/seo';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Liste vide : aucune page construite pendant le build (l'API n'y est pas toujours joignable).
// Les adresses inconnues restent permises et sont construites à la demande.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

// Propriétés reçues de Next.js.
interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

// Titre, description, adresse canonique et carte de partage de l'article.
export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticle(slug);
  // Article absent : la page 404 s'affichera.
  if (!article) return NOT_FOUND_METADATA;
  // Adresse canonique, relative à metadataBase.
  const path = `/articles/${article.slug}`;
  return {
    title: article.title,
    description: article.excerpt || undefined,
    alternates: { canonical: path },
    openGraph: {
      ...OPEN_GRAPH_BASE,
      type: 'article',
      url: path,
      title: article.title,
      description: article.excerpt || undefined,
      publishedTime: article.publishedAt ?? undefined,
      modifiedTime: article.updatedAt,
      authors: article.byline ? [article.byline] : undefined,
      section: article.categories[0]?.name,
      images: article.hero ? [{ url: article.hero.url, alt: article.hero.altText }] : undefined,
    },
    // Grande image sur X quand l'article en a une.
    twitter: { card: article.hero ? 'summary_large_image' : 'summary' },
  };
}

// Composant serveur.
export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  // Article et réglages (logo de l'éditeur pour les données structurées).
  const [article, layout] = await Promise.all([getArticle(slug), getLayout()]);
  // Article inconnu, retiré ou pas encore publié : page 404.
  if (!article) notFound();
  // Données structurées « NewsArticle ».
  const jsonLd = newsArticleJsonLd(article, {
    siteUrl: siteUrl(),
    publisherName: layout?.settings.siteName || 'Office de Radio et Télévision du Mali',
    logoUrl: layout?.settings.logoUrl ?? null,
  });
  return (
    <div className={`${container} py-8`}>
      {/* Données structurées. Le texte est échappé pour ne jamais fermer la balise script. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      {/* Fil d'Ariane : où se trouve la page dans le site. */}
      <nav aria-label="Fil d’Ariane" className="mb-6 text-sm">
        <ol className="flex flex-wrap gap-x-2 text-encre-douce">
          <li>
            <Link href="/" className={linkClass}>
              Accueil
            </Link>
            <span aria-hidden="true"> ›</span>
          </li>
          <li>
            <Link href="/articles" className={linkClass}>
              Articles
            </Link>
            <span aria-hidden="true"> ›</span>
          </li>
          <li aria-current="page" className="line-clamp-1">
            {article.title}
          </li>
        </ol>
      </nav>
      <article className="space-y-6">
        <header className="max-w-[70ch] space-y-3">
          {/* Rubriques, chacune menant à sa page. */}
          {article.categories.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {article.categories.map((category) => (
                <li key={category.slug}>
                  <Link
                    href={`/categories/${category.slug}`}
                    className="text-sm font-bold tracking-wide text-rouge-700 uppercase underline"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <h1 className="text-3xl leading-tight font-black text-encre sm:text-4xl">
            {article.title}
          </h1>
          {article.excerpt ? <p className="text-xl text-encre-douce">{article.excerpt}</p> : null}
          {/* Signature, date et région. */}
          <p className="text-sm text-encre-douce">
            {article.byline ? <>Par {article.byline} · </> : null}
            {article.publishedAt ? (
              <>
                Publié le <time dateTime={article.publishedAt}>{article.publishedLabel}</time>
              </>
            ) : null}
            {article.region ? (
              <>
                {' · '}
                <Link href={`/regions/${article.region.slug}`} className={linkClass}>
                  {article.region.name}
                </Link>
              </>
            ) : null}
          </p>
        </header>
        {/* Image principale, avec son crédit. */}
        {article.hero ? (
          <figure className="max-w-4xl">
            {/* Image servie par l'API, chargée en priorité : c'est le plus gros élément visible. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={article.hero.url}
              alt={article.hero.altText}
              width={1280}
              height={720}
              fetchPriority="high"
              className="aspect-video w-full rounded object-cover"
            />
            {article.hero.credit ? (
              <figcaption className="mt-2 text-sm text-encre-douce">
                Crédit : {article.hero.credit}
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        {/* Texte de l'article. Le HTML vient du back-office et a été assaini par l'API à
            l'enregistrement (liste blanche de balises, sans script ni attribut d'événement). */}
        <div className="corps-article" dangerouslySetInnerHTML={{ __html: article.body }} />
      </article>
      {/* Articles liés. */}
      {article.related.length > 0 ? (
        <section aria-labelledby="articles-lies" className="mt-12 space-y-4">
          <h2 id="articles-lies" className={sectionTitle}>
            À lire aussi
          </h2>
          <ArticleGrid articles={article.related} />
        </section>
      ) : null}
    </div>
  );
}
