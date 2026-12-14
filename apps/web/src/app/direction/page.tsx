// Page d'accueil de la Direction : les trois derniers documents de chaque rubrique (appels
// d'offres, tarifs, anciens directeurs généraux), avec un lien vers la rubrique complète.
// Rendu ISR : la page est gardée en cache et l'API la fait rafraîchir (étiquette « direction »)
// dès qu'un document est enregistré dans le back-office.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne.
import Link from 'next/link';
// Composants.
import { DocumentGrid } from '../../components/document-card';
import { container, linkClass, pageTitle, sectionTitle } from '../../components/styles';
// Adresse publique de l'API (fichiers).
import { publicApiUrl } from '../../lib/api';
// Données.
import { getDirectionOverview } from '../../lib/data';
// Rubriques.
import { DIRECTION_SECTIONS, sectionHref } from '../../lib/direction';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Titre, description et adresse canonique.
export const metadata: Metadata = {
  title: 'Direction générale',
  description:
    'Appels d’offres, tarifs et anciens directeurs généraux de l’Office de Radio et Télévision du Mali.',
  alternates: { canonical: '/direction' },
};

// Composant serveur.
export default async function DirectionPage() {
  // Trois derniers documents de chaque rubrique, en une requête.
  const overview = await getDirectionOverview();
  // Documents de chaque rubrique, dans l'ordre des rubriques.
  const groups = [overview.tenders, overview.tariffs, overview.biographies];
  // Adresse publique de l'API et moment du rendu.
  const apiUrl = publicApiUrl();
  const now = new Date();
  return (
    <div className={`${container} space-y-10 py-8`}>
      <header className="space-y-2">
        <h1 className={pageTitle}>Direction générale</h1>
        <p className="max-w-prose text-encre-douce">
          Les documents publics de la Direction générale de l’ORTM, à consulter et à télécharger.
        </p>
      </header>
      {DIRECTION_SECTIONS.map((section, index) => {
        // Documents de cette rubrique.
        const group = groups[index];
        // Identifiant du titre, pour nommer la section.
        const headingId = `rubrique-${section.slug}`;
        return (
          <section key={section.slug} aria-labelledby={headingId} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={headingId} className={sectionTitle}>
                {section.title}
              </h2>
              {/* Lien vers la rubrique complète, avec le nombre de documents. */}
              {group && group.total > 0 ? (
                <Link href={sectionHref(section)} className={linkClass}>
                  Tout voir<span className="sr-only"> : {section.title}</span> ({group.total})
                </Link>
              ) : null}
            </div>
            <p className="max-w-prose text-encre-douce">{section.intro}</p>
            {group && group.items.length > 0 ? (
              <DocumentGrid documents={group.items} apiUrl={apiUrl} now={now} />
            ) : (
              <p>Aucun document pour l’instant.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
