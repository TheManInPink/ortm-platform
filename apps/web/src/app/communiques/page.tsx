// Communiqués du Conseil des ministres, filtrés par jour, mois et année de la séance.
// Les filtres sont dans l'adresse ; la page est rendue à chaque visite, avec des appels à l'API
// mis en cache (étiquette « communiques »).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et redirection.
import Link from 'next/link';
import { redirect } from 'next/navigation';
// Composants.
import { CommuniqueFilters } from '../../components/communique-filters';
import { CommuniqueItem } from '../../components/communique-item';
import { Pagination } from '../../components/pagination';
import { container, linkClass, pageTitle, secondaryButton } from '../../components/styles';
// Adresse publique de l'API (pièces jointes).
import { publicApiUrl } from '../../lib/api';
// Données.
import { getCommuniques } from '../../lib/data';
// Filtres.
import {
  communiquesHref,
  isCleanSearch,
  parseCommuniqueFilters,
  type CommuniqueFilters as Filters,
  type SearchParams,
} from '../../lib/filters';
// Noms des mois.
import { monthName } from '../../lib/format';

// Propriétés reçues de Next.js.
interface CommuniquesPageProps {
  searchParams: Promise<SearchParams>;
}

// Phrase qui résume les filtres actifs : « du 4 décembre 2026 », « de décembre », « de 2026 ».
function describeFilters({ jour, mois, annee }: Filters): string | null {
  const parts = [jour, mois ? monthName(mois) : undefined, annee].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : null;
}

// Titre et adresse canonique.
export async function generateMetadata({ searchParams }: CommuniquesPageProps): Promise<Metadata> {
  const filters = parseCommuniqueFilters(await searchParams);
  return {
    title: 'Communiqués du Conseil des ministres',
    description: 'Les communiqués du Conseil des ministres du Mali, à lire et à télécharger.',
    alternates: { canonical: communiquesHref(filters) },
  };
}

// Composant serveur.
export default async function CommuniquesPage({ searchParams }: CommuniquesPageProps) {
  // Filtres nettoyés ; adresse propre, sinon redirection.
  const params = await searchParams;
  const filters = parseCommuniqueFilters(params);
  const href = communiquesHref(filters);
  if (!isCleanSearch(params, href)) redirect(href);
  // Communiqués et années disponibles.
  const { communiques, communiqueArchive } = await getCommuniques({
    page: filters.page,
    year: filters.annee,
    month: filters.mois,
    day: filters.jour,
  });
  // Années ayant des communiqués, de la plus récente à la plus ancienne.
  const years = [...new Set(communiqueArchive.map((entry) => entry.year))].sort((a, b) => b - a);
  // Résumé des filtres actifs.
  const summary = describeFilters(filters);
  // Adresse publique de l'API.
  const apiUrl = publicApiUrl();
  return (
    <div className={`${container} space-y-8 py-8`}>
      <h1 className={pageTitle}>Communiqués du Conseil des ministres</h1>
      {/* Filtres par date de séance. */}
      <search className="block space-y-3 rounded bg-papier p-4">
        {/* La clé change avec l'adresse : les listes reprennent les valeurs de l'adresse. */}
        <CommuniqueFilters
          key={href}
          years={years}
          values={{ jour: filters.jour, mois: filters.mois, annee: filters.annee }}
          idPrefix="page-communiques"
        />
        {summary ? (
          <Link href="/communiques" className={secondaryButton}>
            Réinitialiser les filtres
          </Link>
        ) : null}
      </search>
      {/* Résultats. */}
      <section aria-labelledby="resultats-communiques" className="space-y-4">
        <h2 id="resultats-communiques" className="text-xl font-bold text-encre">
          {communiques.total === 0
            ? 'Aucun communiqué'
            : `${communiques.total} communiqué${communiques.total > 1 ? 's' : ''}`}
          {summary ? <span className="font-normal text-encre-douce"> · {summary}</span> : null}
        </h2>
        {communiques.items.length > 0 ? (
          <ul className="divide-y divide-encre-douce/20 rounded bg-papier">
            {communiques.items.map((communique) => (
              <li key={communique.id} className="p-4">
                <CommuniqueItem communique={communique} apiUrl={apiUrl} />
              </li>
            ))}
          </ul>
        ) : communiques.total > 0 ? (
          // Numéro de page trop grand.
          <p>
            Cette page n’existe pas.{' '}
            <Link href={communiquesHref({ ...filters, page: 1 })} className={linkClass}>
              Revenir à la première page
            </Link>
          </p>
        ) : (
          <p>Aucun communiqué ne correspond à cette date.</p>
        )}
        <Pagination
          page={filters.page}
          pageCount={communiques.pageCount}
          hrefFor={(page) => communiquesHref({ ...filters, page })}
        />
      </section>
    </div>
  );
}
