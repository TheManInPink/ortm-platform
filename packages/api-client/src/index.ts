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

// Options du client : l'adresse de l'API est obligatoire.
export type ApiClientOptions = ClientOptions & { baseUrl: string };

// Crée un client REST typé : chemins, paramètres et corps sont vérifiés à la compilation.
export function createApiClient(options: ApiClientOptions) {
  // On délègue à openapi-fetch, typé avec nos routes.
  return createClient<paths>(options);
}

// Type du client, pratique pour l'injecter dans des composants ou des tests.
export type ApiClient = ReturnType<typeof createApiClient>;
