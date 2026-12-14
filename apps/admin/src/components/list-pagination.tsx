// Pagination des listes du back-office : page précédente, numéro de page et page suivante.
// Chaque page est un vrai lien, qui garde les filtres de l'adresse.

// Lien interne de Next.js.
import Link from 'next/link';
// Style des liens.
import { linkClass } from './styles';

// Propriétés.
interface ListPaginationProps {
  // Page affichée et nombre de pages.
  page: number;
  pageCount: number;
  // Adresse d'une page donnée, avec les filtres en cours.
  hrefFor: (page: number) => string;
}

// Composant serveur.
export function ListPagination({ page, pageCount, hrefFor }: ListPaginationProps) {
  // Une seule page : rien à afficher.
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center gap-4">
      {page > 1 && (
        <Link href={hrefFor(page - 1)} className={linkClass}>
          Page précédente
        </Link>
      )}
      <span>
        Page {page} sur {pageCount}
      </span>
      {page < pageCount && (
        <Link href={hrefFor(page + 1)} className={linkClass}>
          Page suivante
        </Link>
      )}
    </nav>
  );
}
