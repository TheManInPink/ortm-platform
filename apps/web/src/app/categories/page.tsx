// Liste des rubriques (catégories) du site.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Styles.
import { container, pageTitle } from '../../components/styles';
// Données.
import { getCategories } from '../../lib/data';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Titre et adresse canonique.
export const metadata: Metadata = {
  title: 'Rubriques',
  description: 'Les rubriques de l’actualité de l’ORTM : politique, économie, société, sport…',
  alternates: { canonical: '/categories' },
};

// Composant serveur.
export default async function CategoriesPage() {
  // Rubriques actives, dans l'ordre choisi par la rédaction.
  const { categories } = await getCategories();
  return (
    <div className={`${container} space-y-6 py-8`}>
      <h1 className={pageTitle}>Rubriques</h1>
      {categories.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <li key={category.id}>
              {/* Grande zone cliquable, facile à toucher sur mobile. */}
              <Link
                href={`/categories/${category.slug}`}
                className="block rounded border border-encre-douce/20 border-l-4 border-l-vert-500 bg-papier p-4 text-lg font-bold text-vert-700 hover:bg-vert-50 hover:text-vert-900"
              >
                {category.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>Les rubriques arrivent bientôt.</p>
      )}
    </div>
  );
}
