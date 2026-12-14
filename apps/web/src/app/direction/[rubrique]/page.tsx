// Une rubrique de la Direction (appels d'offres, tarifs ou anciens directeurs généraux), en
// cartes, page par page. Le numéro de page vit dans l'adresse (?page=2).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne, redirection et page 404.
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
// Composants.
import { DocumentGrid } from '../../../components/document-card';
import { Pagination } from '../../../components/pagination';
import { container, linkClass, pageTitle } from '../../../components/styles';
// Adresse publique de l'API (fichiers).
import { publicApiUrl } from '../../../lib/api';
// Données.
import { getDirectionSection } from '../../../lib/data';
// Rubriques : seules les trois connues ont une page, toute autre adresse donne une page 404.
import { sectionBySlug, sectionHref } from '../../../lib/direction';
// Lecture du numéro de page et forme propre de l'adresse.
import { isCleanSearch, pageNumber, type SearchParams } from '../../../lib/filters';

// Propriétés reçues de Next.js.
interface SectionPageProps {
  params: Promise<{ rubrique: string }>;
  searchParams: Promise<SearchParams>;
}

// Titre, description et adresse canonique de la rubrique.
export async function generateMetadata({ params }: SectionPageProps): Promise<Metadata> {
  const section = sectionBySlug((await params).rubrique);
  if (!section) return { title: 'Page introuvable' };
  return {
    title: section.title,
    description: section.intro,
    alternates: { canonical: sectionHref(section) },
  };
}

// Composant serveur.
export default async function SectionPage({ params, searchParams }: SectionPageProps) {
  // Rubrique demandée.
  const section = sectionBySlug((await params).rubrique);
  if (!section) notFound();
  // Numéro de page nettoyé ; adresse propre, sinon redirection.
  const search = await searchParams;
  const page = pageNumber(search['page']);
  const href = sectionHref(section, page);
  if (!isCleanSearch(search, href)) redirect(href);
  // Documents de la rubrique.
  const { documents } = await getDirectionSection(section.type, page);
  // Adresse publique de l'API et moment du rendu.
  const apiUrl = publicApiUrl();
  const now = new Date();
  return (
    <div className={`${container} space-y-6 py-8`}>
      {/* Fil d'Ariane. */}
      <nav aria-label="Fil d’Ariane">
        <Link href="/direction" className={linkClass}>
          Direction générale
        </Link>
      </nav>
      <header className="space-y-2">
        <h1 className={pageTitle}>{section.title}</h1>
        <p className="max-w-prose text-encre-douce">{section.intro}</p>
      </header>
      {/* Résultats. */}
      <section aria-labelledby="documents-rubrique" className="space-y-4">
        <h2 id="documents-rubrique" className="text-xl font-bold text-encre">
          {documents.total === 0
            ? 'Aucun document'
            : `${documents.total} document${documents.total > 1 ? 's' : ''}`}
        </h2>
        {documents.items.length > 0 ? (
          <DocumentGrid documents={documents.items} apiUrl={apiUrl} now={now} />
        ) : documents.total > 0 ? (
          // Numéro de page trop grand.
          <p>
            Cette page n’existe pas.{' '}
            <Link href={sectionHref(section)} className={linkClass}>
              Revenir à la première page
            </Link>
          </p>
        ) : (
          <p>Aucun document n’est publié dans cette rubrique pour l’instant.</p>
        )}
        <Pagination
          page={page}
          pageCount={documents.pageCount}
          hrefFor={(number) => sectionHref(section, number)}
        />
      </section>
    </div>
  );
}
