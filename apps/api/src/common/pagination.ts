// Pagination uniforme de toutes les listes.

// Type de pagination validée.
import type { Pagination } from '@ortm/domain';

// Page de résultats.
export interface Page<T> {
  // Éléments de la page.
  items: T[];
  // Nombre total d'éléments.
  total: number;
  // Numéro de la page (à partir de 1).
  page: number;
  // Taille de la page.
  pageSize: number;
  // Nombre total de pages.
  pageCount: number;
}

// Traduit une pagination en paramètres Prisma.
export function pageArgs(query: Pagination): { skip: number; take: number } {
  // Décalage et quantité.
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize };
}

// Assemble une page de résultats.
export function toPage<T>(items: T[], total: number, query: Pagination): Page<T> {
  // On calcule le nombre de pages.
  return {
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
  };
}
