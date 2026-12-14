// Passerelle du BFF vers l'API : /bff/api/<chemin> appelle /api/v1/<chemin> avec les jetons
// de la session. Seules les routes de la liste ci-dessous passent : le navigateur ne peut pas
// se servir du BFF pour atteindre le reste de l'API.

// Requête et réponse de Next.js.
import { NextResponse, type NextRequest } from 'next/server';
// Outils du BFF : anti-CSRF, appel avec la session, erreurs.
import {
  applySession,
  callWithSession,
  problemResponse,
  rejectForgery,
} from '../../../../lib/server/bff';

// Identifiant UUID dans un chemin.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

// Routes autorisées et méthodes permises pour chacune.
const ROUTES: { pattern: RegExp; methods: string[] }[] = [
  // Profil et écrans obligatoires du compte.
  { pattern: /^auth\/me$/, methods: ['GET'] },
  { pattern: /^auth\/password$/, methods: ['POST'] },
  { pattern: /^auth\/mfa\/(setup|enable)$/, methods: ['POST'] },
  // Articles : liste, création, lecture, modification, suppression, actions, versions.
  { pattern: /^admin\/articles$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^admin/articles/${UUID}$`), methods: ['GET', 'PATCH', 'DELETE'] },
  { pattern: new RegExp(`^admin/articles/${UUID}/transitions$`), methods: ['POST'] },
  { pattern: new RegExp(`^admin/articles/${UUID}/revisions$`), methods: ['GET'] },
  // Téléversement d'un fichier, et lien signé temporaire pour l'ouvrir.
  { pattern: /^admin\/media$/, methods: ['POST'] },
  { pattern: new RegExp(`^admin/media/${UUID}/signed-url$`), methods: ['GET'] },
  // Régie des directs : liste, planification, état, clé de diffusion et commandes.
  { pattern: /^admin\/lives$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^admin/lives/${UUID}$`), methods: ['GET'] },
  { pattern: new RegExp(`^admin/lives/${UUID}/ingest$`), methods: ['GET'] },
  { pattern: new RegExp(`^admin/lives/${UUID}/(test|start|end|cancel)$`), methods: ['POST'] },
  // Référentiels des formulaires (articles, directs).
  { pattern: /^(categories|regions|channels)$/, methods: ['GET'] },
  // Communiqués et documents de la Direction : liste, création, lecture et modification.
  { pattern: /^admin\/(communiques|documents)$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^admin/(communiques|documents)/${UUID}$`), methods: ['GET', 'PUT'] },
  // Réglages du site.
  { pattern: /^admin\/settings$/, methods: ['GET', 'PATCH'] },
  // Comptes : liste, invitation, modification, permissions individuelles, suppression.
  { pattern: /^admin\/users$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^admin/users/${UUID}$`), methods: ['GET', 'PATCH', 'DELETE'] },
  { pattern: new RegExp(`^admin/users/${UUID}/permissions$`), methods: ['PUT'] },
  { pattern: new RegExp(`^admin/users/${UUID}/invitation$`), methods: ['POST'] },
  // Rôles, catalogue des permissions et transfert du Super-Admin.
  { pattern: /^admin\/(roles|permissions)$/, methods: ['GET'] },
  { pattern: /^admin\/roles\/[A-Z_]{2,30}\/permissions$/, methods: ['PUT'] },
  { pattern: /^admin\/super-admin\/transfer$/, methods: ['POST'] },
  // Redirections des anciennes adresses.
  { pattern: /^admin\/redirects$/, methods: ['GET', 'PUT'] },
  { pattern: new RegExp(`^admin/redirects/${UUID}$`), methods: ['DELETE'] },
  // Lettre d'information : numéros envoyés et nouvel envoi.
  { pattern: /^admin\/newsletter\/issues$/, methods: ['GET', 'POST'] },
  { pattern: new RegExp(`^admin/newsletter/issues/${UUID}$`), methods: ['GET'] },
  // File de tâches : suivi et relance d'une tâche abandonnée.
  { pattern: /^admin\/jobs$/, methods: ['GET'] },
  {
    pattern: new RegExp(
      `^admin/jobs/(media-analyse|lettre-preparation|lettre-envoi)/${UUID}/retry$`,
    ),
    methods: ['POST'],
  },
];

// En-têtes de la requête du navigateur recopiés vers l'API.
const FORWARDED_REQUEST_HEADERS = ['content-type', 'idempotency-key'];
// En-têtes de la réponse de l'API recopiés vers le navigateur.
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'x-request-id',
  'retry-after',
  'idempotent-replayed',
];

// Contexte du route handler : les segments du chemin.
interface Context {
  params: Promise<{ path: string[] }>;
}

// Traitement commun à toutes les méthodes.
async function handle(request: NextRequest, context: Context): Promise<NextResponse> {
  // Chemin demandé, sans le préfixe /bff/api.
  const path = (await context.params).path.join('/');
  // Route connue ?
  const route = ROUTES.find((item) => item.pattern.test(path));
  if (!route) return problemResponse(404, 'INTROUVABLE', 'Ressource introuvable');
  // Méthode permise ?
  if (!route.methods.includes(request.method))
    return problemResponse(405, 'METHODE_INTERDITE', 'Méthode non permise');
  // Toute modification passe les contrôles anti-CSRF.
  if (request.method !== 'GET') {
    const rejected = rejectForgery(request);
    if (rejected) return rejected;
  }
  // En-têtes utiles à l'API.
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Corps lu en entier (il peut être renvoyé après un renouvellement des jetons).
  const body = ['GET', 'DELETE'].includes(request.method) ? undefined : await request.arrayBuffer();
  // Appel à l'API au nom de la session, avec les paramètres d'URL.
  let call;
  try {
    call = await callWithSession(request, `/${path}${request.nextUrl.search}`, {
      method: request.method,
      body,
      headers,
    });
  } catch {
    // Réseau coupé ou délai dépassé.
    return problemResponse(503, 'API_INDISPONIBLE', 'Le service ne répond pas. Réessayez.');
  }
  // Pas de session utilisable.
  if (!call.response) {
    // Session terminée : il faut se reconnecter.
    if (call.ended)
      return applySession(
        problemResponse(401, 'SESSION_EXPIREE', 'Votre session a pris fin. Reconnectez-vous.'),
        call,
      );
    // Renouvellement impossible pour l'instant.
    return problemResponse(503, 'API_INDISPONIBLE', 'Le service ne répond pas. Réessayez.');
  }
  // Session refusée par l'API : message clair, cookies effacés. Un autre 401 (mot de passe
  // redemandé et faux) est recopié tel quel plus bas.
  if (call.ended)
    return applySession(
      problemResponse(401, 'SESSION_EXPIREE', 'Votre session a pris fin. Reconnectez-vous.'),
      call,
    );
  // Réponse de l'API recopiée : statut, corps et quelques en-têtes.
  const responseHeaders = new Headers({ 'cache-control': 'no-store' });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = call.response.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  // Une réponse 204 n'a pas de corps.
  const content = call.response.status === 204 ? null : await call.response.arrayBuffer();
  const response = new NextResponse(content, {
    status: call.response.status,
    headers: responseHeaders,
  });
  // Nouveaux jetons éventuels.
  return applySession(response, call);
}

// Méthodes exposées par la passerelle.
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
