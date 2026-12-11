// Tests de la pagination.

// Rendu et requêtes.
import { render, screen } from '@testing-library/react';
// Éléments testés.
import { Pagination, visiblePages } from './pagination';

describe('pagination', () => {
  // Numéros visibles.
  it('montre la première, la dernière et les voisines de la page en cours', () => {
    expect(visiblePages(1, 3)).toEqual([1, 2, 3]);
    expect(visiblePages(6, 12)).toEqual([1, null, 4, 5, 6, 7, 8, null, 12]);
  });

  // Liens et page en cours.
  it('annonce la page en cours et garde les filtres dans les liens', () => {
    render(
      <Pagination page={2} pageCount={4} hrefFor={(page) => `/articles?q=eau&page=${page}`} />,
    );
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Suivante' })).toHaveAttribute(
      'href',
      '/articles?q=eau&page=3',
    );
  });

  // Une seule page : rien.
  it('disparaît quand il n’y a qu’une page', () => {
    const { container } = render(<Pagination page={1} pageCount={1} hrefFor={String} />);
    expect(container).toBeEmptyDOMElement();
  });
});
