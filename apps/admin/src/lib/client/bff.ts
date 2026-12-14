// Appels du navigateur vers le BFF (/bff/...). Ce fichier tourne dans le navigateur : il ne voit
// aucun jeton de session (ils sont dans des cookies HttpOnly), seulement le jeton anti-CSRF,
// que le serveur a mis dans la page.

// Nom de l'en-tête du jeton anti-CSRF.
import { CSRF_HEADER } from '../session/session';
// Formes des erreurs.
import type { FieldError, Problem } from '../types';

// Erreur renvoyée par le BFF ou par l'API, prête à être affichée.
export class BffError extends Error {
  // Statut HTTP (0 quand le réseau est coupé).
  readonly status: number;
  // Code stable, par exemple VERSION_OBSOLETE.
  readonly code: string;
  // Erreurs par champ de formulaire.
  readonly errors: FieldError[];

  // Construit l'erreur à partir d'un problème.
  constructor(problem: Problem) {
    super(problem.detail);
    this.name = 'BffError';
    this.status = problem.status;
    this.code = problem.code;
    this.errors = problem.errors ?? [];
  }
}

// Options d'un appel.
export interface BffInit {
  // Méthode HTTP (GET par défaut).
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  // Corps JSON.
  json?: unknown;
  // Corps multipart (téléversement de fichier).
  form?: FormData;
  // Clé d'idempotence : la même requête envoyée deux fois ne crée qu'un seul élément.
  idempotencyKey?: string;
}

// Appelle le BFF et renvoie le corps de la réponse, ou lève une BffError.
export async function bffRequest<T>(csrfToken: string, path: string, init: BffInit = {}) {
  // Méthode.
  const method = init.method ?? 'GET';
  // En-têtes.
  const headers = new Headers({ accept: 'application/json' });
  // Toute modification porte le jeton anti-CSRF.
  if (method !== 'GET') headers.set(CSRF_HEADER, csrfToken);
  // Clé d'idempotence éventuelle.
  if (init.idempotencyKey) headers.set('idempotency-key', init.idempotencyKey);
  // Corps : JSON, ou formulaire multipart (le navigateur écrit alors lui-même le type).
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  } else if (init.form) {
    body = init.form;
  }
  // Envoi. L'adresse est complétée avec celle de la page (les tests n'ont pas d'adresse relative).
  let response: Response;
  try {
    response = await fetch(new URL(path, window.location.origin), {
      method,
      headers,
      body,
      credentials: 'same-origin',
    });
  } catch {
    // Réseau coupé.
    throw new BffError({
      status: 0,
      code: 'RESEAU',
      detail: 'Pas de connexion au serveur. Vérifiez le réseau puis réessayez.',
    });
  }
  // Réponse sans corps.
  if (response.status === 204) return undefined as T;
  // Corps JSON (ou rien s'il est illisible).
  const data: unknown = await response.json().catch(() => null);
  // Erreur : on la transforme en BffError.
  if (!response.ok) throw new BffError(toProblem(data, response.status));
  // Succès.
  return data as T;
}

// Complète un corps d'erreur qui ne serait pas un « problem+json » complet.
function toProblem(data: unknown, status: number): Problem {
  // Champs éventuellement présents.
  const body = (data ?? {}) as Partial<Problem>;
  return {
    status,
    code: body.code ?? (status === 429 ? 'TROP_DE_REQUETES' : 'ERREUR'),
    detail: body.detail ?? 'Une erreur inattendue est survenue.',
    errors: Array.isArray(body.errors) ? body.errors : [],
  };
}

// Message à afficher pour une erreur, avec des phrases plus claires pour les cas courants.
export function errorMessage(error: unknown): string {
  // Erreur inconnue.
  if (!(error instanceof BffError)) return 'Une erreur inattendue est survenue.';
  // Jeton anti-CSRF ou origine refusés : la page est trop ancienne.
  if (error.code === 'JETON_CSRF' || error.code === 'ORIGINE_REFUSEE')
    return 'La page a expiré. Rechargez-la puis recommencez.';
  // Trop d'essais.
  if (error.status === 429) return 'Trop de tentatives. Patientez une minute puis réessayez.';
  // Sinon, le message de l'API, déjà en français.
  return error.message;
}
