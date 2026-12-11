// Liste des régions du Mali et du district de Bamako.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Styles.
import { container, pageTitle } from '../../components/styles';
// Données.
import { getRegions } from '../../lib/data';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Titre et adresse canonique.
export const metadata: Metadata = {
  title: 'Régions',
  description: 'L’actualité des régions du Mali et du district de Bamako sur le site de l’ORTM.',
  alternates: { canonical: '/regions' },
};

// Composant serveur.
export default async function RegionsPage() {
  // Régions et district, dans l'ordre de la base.
  const { regions } = await getRegions();
  return (
    <div className={`${container} space-y-6 py-8`}>
      <h1 className={pageTitle}>Régions</h1>
      {regions.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {regions.map((region) => (
            <li key={region.id}>
              <Link
                href={`/regions/${region.slug}`}
                className="block rounded border border-encre-douce/20 border-l-4 border-l-jaune-400 bg-papier p-4 hover:bg-jaune-50"
              >
                <span className="block text-lg font-bold text-vert-700">{region.name}</span>
                {/* Chef-lieu, quand il est connu (le district n'en a pas). */}
                {region.capital ? (
                  <span className="text-sm text-encre-douce">Chef-lieu : {region.capital}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>Les régions arrivent bientôt.</p>
      )}
    </div>
  );
}
