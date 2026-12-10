// Page d'un article : statut, actions possibles, formulaire ou aperçu, et historique des
// relectures. Les boutons affichés dépendent de /auth/me (permissions) et de availableActions
// (statut), calculés ici avec les règles de @ortm/domain. L'API revérifie tout à l'envoi.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404 de Next.js.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Règles du domaine.
import { allowedArticleActions, can, canEditArticle } from '@ortm/domain';
// Aperçu, espace de travail et pastille de statut.
import { ArticlePreview } from '../../../../components/article-preview';
import { ArticleWorkspace } from '../../../../components/article-workspace';
import { StatusBadge } from '../../../../components/status-badge';
// Style des liens.
import { linkClass } from '../../../../components/styles';
// Libellés et acteur.
import { formatDateTime, toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { AdminArticle, Category, Region } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Article' };

// Forme d'un identifiant UUID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Propriétés reçues de Next.js.
interface ArticlePageProps {
  // Identifiant de l'article dans l'adresse.
  params: Promise<{ id: string }>;
}

// Page.
export default async function ArticlePage({ params }: ArticlePageProps) {
  // Identifiant mal formé : inutile d'appeler l'API.
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  // Personne connectée.
  const me = await requireActor();
  const actor = toActor(me);
  // Article et référentiels du formulaire, en parallèle.
  const [article, categories, regions] = await Promise.all([
    serverApi<AdminArticle>(`/admin/articles/${id}`),
    serverApi<Category[]>('/categories'),
    serverApi<Region[]>('/regions'),
  ]);
  // Droits sur cet article.
  const editable = canEditArticle(actor, article);
  const actions = allowedArticleActions(actor, article);
  const canDelete = can(actor, 'article:delete');

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <p>
        <Link href="/articles" className={linkClass}>
          ← Tous les articles
        </Link>
      </p>
      {/* En-tête : titre, statut et informations. */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold text-encre">{article.title}</h1>
        <StatusBadge status={article.status} />
      </div>
      <p className="mt-2 text-sm text-encre-douce">
        Auteur : {article.authorName} · Version {article.version} · Modifié le{' '}
        {formatDateTime(article.updatedAt)}
        {article.scheduledAt && ` · Publication prévue le ${formatDateTime(article.scheduledAt)}`}
      </p>
      {article.archiveReason && (
        <p className="mt-2 text-sm">Motif du retrait : {article.archiveReason}</p>
      )}
      {/* Actions, puis formulaire ou aperçu. */}
      <ArticleWorkspace
        article={article}
        categories={categories}
        regions={regions}
        editable={editable}
        actions={actions}
        canDelete={canDelete}
        preview={<ArticlePreview article={article} />}
      />
      {/* Historique des relectures. */}
      {article.reviews.length > 0 && (
        <section aria-labelledby="relectures-titre" className="mt-10">
          <h2 id="relectures-titre" className="text-xl font-bold">
            Relectures
          </h2>
          <ul className="mt-3 space-y-3">
            {article.reviews.map((review) => (
              <li key={review.id} className="rounded border border-encre-douce/30 p-3">
                <p className="font-semibold">
                  {review.decision === 'APPROUVE' ? 'Approuvé' : 'Correction demandée'} par{' '}
                  {review.reviewer}, le {formatDateTime(review.createdAt)} (version {review.version}
                  )
                </p>
                {review.comment && <p className="mt-1">{review.comment}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
