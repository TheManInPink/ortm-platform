// Aperçu d'un article en lecture seule, quand la personne ne peut pas modifier son texte
// (par exemple un administrateur qui relit un article approuvé avant de le publier).

// Forme de l'article.
import type { AdminArticle } from '../lib/types';

// Aperçu.
export function ArticlePreview({ article }: { article: AdminArticle }) {
  return (
    <article className="rounded border border-encre-douce/30 bg-papier p-6">
      {/* Illustration servie par l'API. */}
      {article.hero && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={article.hero.url}
          alt={article.hero.altText}
          className="mb-4 max-h-80 w-full rounded object-cover"
        />
      )}
      <h2 className="text-2xl font-bold">{article.title}</h2>
      <p className="mt-1 text-encre-douce">Par {article.byline}</p>
      {article.excerpt && <p className="mt-4 text-lg font-semibold">{article.excerpt}</p>}
      {/* Le texte est du HTML déjà nettoyé par l'API à l'enregistrement (liste blanche de
          balises, aucun script ni attribut d'événement) : on peut l'afficher tel quel. */}
      <div
        className="mt-4 space-y-3 [&_a]:text-vert-700 [&_a]:underline [&_h2]:text-xl [&_h2]:font-bold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
        dangerouslySetInnerHTML={{ __html: article.body }}
      />
    </article>
  );
}
