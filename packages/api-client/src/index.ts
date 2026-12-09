// Client typé de l'API ORTM, partagé par le site public et le back-office.
// Les types sont générés à partir des contrats (apps/api/contract) : si l'API change sans que
// le front suive, c'est la compilation qui le signale, pas l'utilisateur.

// Petit client HTTP qui s'appuie sur les types OpenAPI (aucune génération de code à l'exécution).
import createClient, { type ClientOptions } from 'openapi-fetch';
// Types REST générés par openapi-typescript.
import type { components, paths } from './generated/openapi.js';

// Routes REST et schémas, pour typer ses propres fonctions.
export type { components, paths };
// Types GraphQL générés par GraphQL Code Generator, regroupés sous « Gql ».
export type * as Gql from './generated/graphql.js';

// Valeur de tri permise par une route REST qui accepte « sort ».
type SortOf<P extends keyof paths> = paths[P] extends {
  get: { parameters: { query?: { sort?: infer S } } };
}
  ? NonNullable<S>
  : never;

// Tris des listes publiques, lus dans le contrat OpenAPI.
// En GraphQL, « sort » est déclaré comme simple texte. L'API y applique pourtant la même liste
// qu'en REST : ces types servent donc aussi à typer les variables des requêtes GraphQL.
export interface Sorts {
  // Articles.
  articles: SortOf<'/api/v1/articles'>;
  // Journaux télévisés.
  newscasts: SortOf<'/api/v1/newscasts'>;
  // Émissions.
  programs: SortOf<'/api/v1/programs'>;
  // Documents de la Direction.
  documents: SortOf<'/api/v1/documents'>;
  // Communiqués du Conseil des ministres.
  communiques: SortOf<'/api/v1/communiques'>;
  // Rediffusions.
  replays: SortOf<'/api/v1/replays'>;
}

// Options du client : l'adresse de l'API est obligatoire.
export type ApiClientOptions = ClientOptions & { baseUrl: string };

// Crée un client REST typé : chemins, paramètres et corps sont vérifiés à la compilation.
export function createApiClient(options: ApiClientOptions) {
  // On délègue à openapi-fetch, typé avec nos routes.
  return createClient<paths>(options);
}

// Type du client, pratique pour l'injecter dans des composants ou des tests.
export type ApiClient = ReturnType<typeof createApiClient>;
