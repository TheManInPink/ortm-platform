// Lecture des données de l'API par les pages serveur du back-office.
// Le jeton d'accès est lu dans le cookie HttpOnly et envoyé à l'API par ce serveur : il
// n'apparaît jamais dans le HTML ni dans le JavaScript envoyés au navigateur.

// Interdit d'importer ce fichier dans un composant client (erreur de compilation).
import 'server-only';
// Mémoire limitée à une requête : /auth/me n'est demandé qu'une fois par page.
import { cache } from 'react';
// Cookies et en-têtes de la requête en cours.
import { cookies, headers } from 'next/headers';
// Redirections et page 404 de Next.js.
import { notFound, redirect } from 'next/navigation';
// Nom du cookie du jeton d'accès.
import { ACCESS_COOKIE } from '../session/session';
// Appel à l'API.
import { fetchApi, upstreamHeaders } from '../session/upstream';
// Formes des réponses.
import type { Me, Problem } from '../types';

// L'API ne répond pas (panne, réseau, délai dépassé).
export class ApiUnavailableError extends Error {
  // Message pour les journaux du serveur.
  constructor() {
    super('L’API ne répond pas');
    this.name = 'ApiUnavailableError';
  }
}

// L'API a répondu par une erreur que la page ne sait pas traiter.
export class ApiProblemError extends Error {
  // On garde le problème complet.
  constructor(readonly problem: Problem) {
    super(problem.detail);
    this.name = 'ApiProblemError';
  }
}

// Chemin de la page en cours, posé par proxy.ts.
export async function currentPath(): Promise<string> {
  // En-tête ajouté par le proxy, sinon le tableau de bord.
  return (await headers()).get('x-pathname') ?? '/';
}

// Paramètres d'URL envoyés à l'API (les valeurs vides sont ignorées).
export type Query = Record<string, string | number | boolean | undefined>;

// Appel brut : renvoie la réponse de l'API, ou lève ApiUnavailableError.
async function send(path: string, query?: Query): Promise<Response> {
  // Jeton lu dans le cookie, et en-têtes de la requête du navigateur.
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  const source = await headers();
  // Paramètres d'URL.
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const suffix = params.size > 0 ? `?${params}` : '';
  try {
    // Lecture seule : les pages ne font que des GET.
    return await fetchApi(`${path}${suffix}`, {
      method: 'GET',
      headers: upstreamHeaders(source, token),
    });
  } catch {
    // Réseau coupé ou délai dépassé.
    throw new ApiUnavailableError();
  }
}

// Lit le corps d'une réponse en erreur comme un « problem+json ».
async function problemOf(response: Response): Promise<Problem> {
  try {
    // Corps envoyé par l'API.
    const body = (await response.json()) as Partial<Problem>;
    // On complète ce qui manque.
    return {
      status: response.status,
      code: body.code ?? 'ERREUR',
      detail: body.detail ?? 'Erreur inattendue',
      errors: body.errors ?? [],
    };
  } catch {
    // Corps illisible.
    return { status: response.status, code: 'ERREUR', detail: 'Erreur inattendue', errors: [] };
  }
}

// Appel d'une route de l'API depuis une page serveur, avec les réactions communes :
// 401 → page de connexion, 403 « compte à mettre en conformité » → écran obligatoire,
// 404 → page introuvable, 5xx ou panne → erreur affichée par error.tsx.
export async function serverApi<T>(path: string, query?: Query): Promise<T> {
  // Appel.
  const response = await send(path, query);
  // Succès.
  if (response.ok) return (await response.json()) as T;
  // Détail de l'erreur.
  const problem = await problemOf(response);
  // Session absente ou fermée : on revient ici après la connexion.
  if (response.status === 401)
    redirect(`/connexion?suite=${encodeURIComponent(await currentPath())}`);
  // Mot de passe provisoire : écran obligatoire.
  if (problem.code === 'MOT_DE_PASSE_A_CHANGER')
    redirect(`/compte/mot-de-passe?suite=${encodeURIComponent(await currentPath())}`);
  // Double authentification exigée par le rôle : écran obligatoire.
  if (problem.code === 'MFA_A_ACTIVER')
    redirect(
      `/compte/double-authentification?obligatoire=1&suite=${encodeURIComponent(await currentPath())}`,
    );
  // Ressource absente ou invisible pour ce compte.
  if (response.status === 404) notFound();
  // L'API est en panne (base de données injoignable...).
  if (response.status >= 500) throw new ApiUnavailableError();
  // Autre erreur.
  throw new ApiProblemError(problem);
}

// Profil de la personne connectée, demandé une seule fois par requête.
export const getMe = cache(() => serverApi<Me>('/auth/me'));

// Profil, ou null sans session valable. Sert à la page de connexion, qui ne doit pas
// rediriger vers elle-même.
export async function findMe(): Promise<Me | null> {
  // Pas de cookie : inutile d'appeler l'API.
  if (!(await cookies()).get(ACCESS_COOKIE)) return null;
  try {
    // Appel brut, sans redirection.
    const response = await send('/auth/me');
    // Profil si la session est bonne.
    return response.ok ? ((await response.json()) as Me) : null;
  } catch {
    // API injoignable : on affiche le formulaire, qui montrera la panne.
    return null;
  }
}

// Profil d'une personne qui a le droit d'utiliser le back-office. Tant que le mot de passe est
// provisoire, on renvoie vers l'écran de changement (l'API refuserait de toute façon).
export async function requireActor(): Promise<Me> {
  // Profil (redirige vers la connexion si besoin).
  const me = await getMe();
  // Écran obligatoire.
  if (me.mustChangePassword)
    redirect(`/compte/mot-de-passe?suite=${encodeURIComponent(await currentPath())}`);
  // Profil utilisable.
  return me;
}
