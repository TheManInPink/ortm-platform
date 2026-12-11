// Pagination d'une liste. Chaque page est un vrai lien : on peut l'ouvrir dans un nouvel
// onglet, la partager, et le bouton « Précédent » du navigateur fonctionne.

// Lien interne de Next.js.
import Link from 'next/link';

// Propriétés.
export interface PaginationProps {
  // Page affichée.
  page: number;
  // Nombre total de pages.
  pageCount: number;
  // Adresse d'une page donnée (les filtres en cours y sont gardés).
  hrefFor: (page: number) => string;
}

// Numéros affichés : la première, la dernière, et deux de chaque côté de la page en cours.
// Les trous sont marqués par null (points de suspension).
export function visiblePages(page: number, pageCount: number): (number | null)[] {
  const pages: (number | null)[] = [];
  for (let number = 1; number <= pageCount; number += 1) {
    // Numéro à montrer.
    if (number === 1 || number === pageCount || Math.abs(number - page) <= 2) pages.push(number);
    // Premier numéro caché d'un trou : un seul « … ».
    else if (pages.at(-1) !== null) pages.push(null);
  }
  return pages;
}

// Style commun des cases.
const cell =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded border px-3 font-semibold';

// Composant serveur.
export function Pagination({ page, pageCount, hrefFor }: PaginationProps) {
  // Une seule page : rien à afficher.
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-8">
      <ul className="flex flex-wrap items-center gap-2">
        {/* Page précédente. */}
        {page > 1 ? (
          <li>
            <Link
              href={hrefFor(page - 1)}
              className={`${cell} border-encre-douce/40 bg-papier text-vert-700 hover:bg-fond`}
            >
              Précédente
            </Link>
          </li>
        ) : null}
        {visiblePages(page, pageCount).map((number, index) =>
          number === null ? (
            // Trou dans la numérotation, sans intérêt pour un lecteur d'écran.
            <li key={`trou-${index}`} aria-hidden="true" className="px-1">
              …
            </li>
          ) : (
            <li key={number}>
              <Link
                href={hrefFor(number)}
                // Nom lu par les lecteurs d'écran : « Page 3 » plutôt que « 3 ».
                aria-label={`Page ${number}`}
                // La page en cours est annoncée comme telle.
                aria-current={number === page ? 'page' : undefined}
                className={
                  number === page
                    ? `${cell} border-vert-700 bg-vert-700 text-papier`
                    : `${cell} border-encre-douce/40 bg-papier text-vert-700 hover:bg-fond`
                }
              >
                {number}
              </Link>
            </li>
          ),
        )}
        {/* Page suivante. */}
        {page < pageCount ? (
          <li>
            <Link
              href={hrefFor(page + 1)}
              className={`${cell} border-encre-douce/40 bg-papier text-vert-700 hover:bg-fond`}
            >
              Suivante
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
