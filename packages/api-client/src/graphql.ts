// Appel GraphQL typé, utilisé par le site public.
// Chaque requête écrite dans src/operations devient un document typé (HomeDocument...). Cette
// fonction l'envoie à l'API et renvoie sa réponse avec le bon type, sans dépendre de Next.js :
// le site lui passe ses propres options de cache dans « init ».

// Type des documents produits par GraphQL Code Generator.
import type { TypedDocumentString } from './generated/operations.js';

// Erreur levée quand l'API ne donne pas de réponse exploitable.
export class ApiRequestError extends Error {
  // Code lisible par le programme (INTROUVABLE, API_INJOIGNABLE...), statut HTTP équivalent, et
  // identifiant donné à la requête par l'API, pour retrouver la même erreur dans ses journaux.
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

// Une requête sans variable obligatoire peut se passer de « variables ».
type VariablesOption<TVariables> =
  Record<string, never> extends TVariables ? { variables?: TVariables } : { variables: TVariables };

// Options d'un appel.
export type GraphqlRequestOptions<TVariables> = VariablesOption<TVariables> & {
  // Adresse de l'API, sans « /graphql ».
  baseUrl: string;
  // Options passées à fetch (par exemple « next » pour le cache de Next.js).
  init?: RequestInit;
  // Attente maximale en millisecondes (10 secondes par défaut).
  timeoutMs?: number;
  // Fonction fetch à utiliser (celle du système par défaut, une fausse dans les tests).
  fetch?: typeof fetch;
};

// Forme d'une réponse GraphQL.
interface GraphqlResponse<TResult> {
  // Données demandées.
  data?: TResult | null;
  // Erreurs, avec le code et le statut ajoutés par l'API dans « extensions ».
  errors?: {
    message: string;
    extensions?: { code?: string; status?: number; requestId?: string };
  }[];
}

// Nom de l'opération (« query Home » donne « Home »), envoyé pour les journaux de l'API.
export function operationName(document: string): string | undefined {
  return /\b(?:query|mutation)\s+(\w+)/.exec(document)?.[1];
}

// Envoie une requête GraphQL et renvoie ses données, ou lève une ApiRequestError.
export async function requestGraphql<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  options: GraphqlRequestOptions<TVariables>,
): Promise<TResult> {
  // Texte de la requête.
  const query = document.toString();
  // Délai maximal, combiné avec un éventuel signal de l'appelant.
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 10_000);
  const signal = options.init?.signal ? AbortSignal.any([options.init.signal, timeout]) : timeout;
  // Réponse HTTP.
  let response: Response;
  try {
    // POST classique : la requête et ses variables dans un corps JSON.
    response = await (options.fetch ?? fetch)(`${options.baseUrl}/graphql`, {
      ...options.init,
      method: 'POST',
      headers: {
        ...Object.fromEntries(new Headers(options.init?.headers)),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: options.variables ?? {},
        operationName: operationName(query),
      }),
      signal,
    });
  } catch {
    // Serveur éteint, adresse fausse ou délai dépassé.
    throw new ApiRequestError('L’API ne répond pas', 'API_INJOIGNABLE', 503);
  }
  // Corps JSON.
  const body = (await response.json().catch(() => null)) as GraphqlResponse<TResult> | null;
  // Réponse qui n'est pas du GraphQL (page d'erreur d'un proxy, par exemple).
  if (!body)
    throw new ApiRequestError(
      'Réponse illisible de l’API',
      'REPONSE_INVALIDE',
      502,
      response.headers.get('x-request-id') ?? undefined,
    );
  // Première erreur signalée par l'API, avec son code (INTROUVABLE pour un article absent).
  const [first] = body.errors ?? [];
  if (first)
    throw new ApiRequestError(
      first.message,
      first.extensions?.code ?? 'ERREUR_GRAPHQL',
      first.extensions?.status ?? (response.ok ? 500 : response.status),
      first.extensions?.requestId ?? response.headers.get('x-request-id') ?? undefined,
    );
  // Données absentes sans erreur : réponse anormale.
  if (!body.data) throw new ApiRequestError('Réponse vide de l’API', 'REPONSE_INVALIDE', 502);
  // Données typées.
  return body.data;
}
