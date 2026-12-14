// Outils communs aux listes du back-office (communiqués, documents, comptes, journal...).
// Les filtres vivent dans l'adresse de la page, comme pour les articles : on peut partager une
// recherche, revenir en arrière ou recharger sans rien perdre. Chaque valeur est vérifiée avec
// le schéma de l'API : une valeur fausse est simplement ignorée, au lieu de faire échouer la page.

// Type d'un schéma Zod.
import type { ZodType } from 'zod';

// Paramètres d'adresse tels que Next.js les donne à une page.
export type SearchParams = Record<string, string | string[] | undefined>;

// Première valeur d'un paramètre (un paramètre répété donne une liste).
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// Valeur d'un paramètre vérifiée par un schéma Zod de l'API, ou undefined.
export function readParam<T>(
  schema: ZodType<T>,
  value: string | string[] | undefined,
): T | undefined {
  // Champ vide : comme s'il n'y avait rien.
  const raw = firstParam(value) || undefined;
  if (raw === undefined) return undefined;
  // Valeur acceptée par l'API, sinon rien.
  const result = schema.safeParse(raw);
  return result.success ? result.data : undefined;
}

// Adresse d'une liste avec ses filtres. Les valeurs vides et la page 1 sont omises : une même
// recherche a toujours la même adresse.
export function listHref(
  path: string,
  values: Record<string, string | number | boolean | undefined | null>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    // Valeurs vides, fausses ou première page : rien dans l'adresse.
    if (value === undefined || value === null || value === '' || value === false) continue;
    if (key === 'page' && value === 1) continue;
    params.set(key, value === true ? '1' : String(value));
  }
  return params.size > 0 ? `${path}?${params}` : path;
}

// Forme d'un identifiant UUID : un identifiant mal formé n'a pas besoin d'aller jusqu'à l'API.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Vrai pour un identifiant UUID bien formé.
export function isUuid(value: string): boolean {
  return UUID.test(value);
}
