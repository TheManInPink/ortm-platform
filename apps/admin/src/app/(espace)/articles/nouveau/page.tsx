// Rédaction d'un nouvel article. Il commence toujours comme un brouillon de son auteur.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Formulaire.
import { ArticleForm } from '../../../../components/article-form';
// Style des liens.
import { linkClass } from '../../../../components/styles';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { Category, Region } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Nouvel article' };

// Page.
export default async function NewArticlePage() {
  // Personne connectée.
  const me = await requireActor();
  // Sans le droit de rédiger, on l'explique au lieu d'afficher un formulaire refusé à l'envoi.
  if (!can(toActor(me), 'article:create'))
    return (
      <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
        <h1 className="text-3xl font-bold text-encre">Nouvel article</h1>
        <p className="mt-4">Votre compte n’a pas le droit de rédiger des articles.</p>
      </main>
    );
  // Catégories et régions proposées dans le formulaire.
  const [categories, regions] = await Promise.all([
    serverApi<Category[]>('/categories'),
    serverApi<Region[]>('/regions'),
  ]);
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <p>
        <Link href="/articles" className={linkClass}>
          ← Tous les articles
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">Nouvel article</h1>
      <p className="mt-2 mb-8 text-encre-douce">
        L’article reste un brouillon visible de vous seul jusqu’à ce que vous le soumettiez à la
        relecture.
      </p>
      <ArticleForm categories={categories} regions={regions} />
    </main>
  );
}
