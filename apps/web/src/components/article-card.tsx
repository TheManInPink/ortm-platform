// Carte d'un article dans une liste : image, rubrique, titre, chapô et date.

// Lien interne de Next.js.
import Link from 'next/link';
// Type de l'article, généré depuis la requête GraphQL.
import type { ArticleCardFragment } from '@ortm/api-client';

// Propriétés.
export interface ArticleCardProps {
  // Article affiché.
  article: ArticleCardFragment;
  // Niveau du titre, pour garder une hiérarchie de titres correcte selon la page.
  headingLevel?: 'h2' | 'h3';
}

// Composant serveur.
export function ArticleCard({ article, headingLevel = 'h3' }: ArticleCardProps) {
  // Balise du titre.
  const Heading = headingLevel;
  // Première rubrique, affichée au-dessus du titre.
  const category = article.categories[0];
  return (
    // « relative » : le lien du titre couvre toute la carte (voir after:absolute plus bas).
    <article className="relative flex h-full flex-col overflow-hidden rounded border border-encre-douce/20 bg-papier">
      {article.hero ? (
        // Image servie par l'API : son adresse n'est connue qu'au rendu.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={article.hero.url}
          alt={article.hero.altText}
          width={640}
          height={360}
          loading="lazy"
          className="aspect-video w-full object-cover"
        />
      ) : null}
      <div className="flex flex-1 flex-col gap-2 p-4">
        {/* Rubrique, en texte simple : le lien vers la rubrique est sur sa propre page. */}
        {category ? (
          <p className="text-sm font-bold tracking-wide text-rouge-700 uppercase">
            {category.name}
          </p>
        ) : null}
        <Heading className="text-lg leading-snug font-bold text-encre">
          {/* Toute la carte est cliquable grâce au pseudo-élément, mais un seul lien est lu. */}
          <Link
            href={`/articles/${article.slug}`}
            className="hover:text-vert-700 hover:underline after:absolute after:inset-0"
          >
            {article.title}
          </Link>
        </Heading>
        {article.excerpt ? <p className="text-encre-douce">{article.excerpt}</p> : null}
        {/* Date de publication, au format demandé par l'ORTM (« 04 12, 2026 »). */}
        {article.publishedAt ? (
          <p className="mt-auto text-sm text-encre-douce">
            <time dateTime={article.publishedAt}>{article.publishedLabel}</time>
            {article.region ? <> · {article.region.name}</> : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}

// Grille de cartes, une colonne sur mobile, jusqu'à trois sur grand écran.
export function ArticleGrid({
  articles,
  headingLevel,
}: {
  articles: readonly ArticleCardFragment[];
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {articles.map((article) => (
        <li key={article.id}>
          <ArticleCard article={article} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
