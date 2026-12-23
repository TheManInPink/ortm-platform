// Commandes envoyées à la fausse API (tools/fake-api.mjs) et au site pendant les tests.

// Client HTTP et page fournis par Playwright.
import type { APIRequestContext, Page } from '@playwright/test';

// Variable d'environnement fixée dans playwright.config.mts.
function env(name: 'FAKE_API_URL' | 'REVALIDATE_SECRET'): string {
  // Sans elle, les tests ne sauraient pas où envoyer leurs commandes.
  const value = process.env[name];
  if (!value) throw new Error(`${name} manque : lancez les tests avec playwright.config.mts`);
  return value;
}

// Vérifie qu'une commande a bien été prise en compte.
async function ensureOk(response: { ok(): boolean; status(): number }, what: string) {
  if (!response.ok()) throw new Error(`${what} : réponse ${response.status()}`);
}

// Simule une panne de l'API (false) ou son retour à la normale (true).
export async function setApiReady(request: APIRequestContext, ready: boolean): Promise<void> {
  // Commande réservée aux tests.
  await ensureOk(
    await request.post(`${env('FAKE_API_URL')}/__test/etat?ready=${ready}`),
    'Fausse API',
  );
}

// État vu par la fausse API.
interface FakeApiState {
  // Dernier identifiant de corrélation reçu.
  lastRequestId: string | null;
  // Dernière inscription à la lettre.
  lastSubscription: { email: string; consent: boolean; forwardedIp: boolean } | null;
  // Dernières requêtes GraphQL : opération, mot cherché, et ce qu'elles disent de l'appelant.
  graphqlCalls: GraphqlCall[];
  // Demandes reçues pour le flux HLS en panne de la Chaîne 2.
  hlsRequests: number;
  // Erreurs reçues par le faux GlitchTip.
  errorEvents: ErrorEvent[];
  // Mesures de vitesse envoyées par le site.
  webVitals: {
    page: string;
    metrics: { name: string; value: number }[];
    serverKey: boolean;
  }[];
}

// Erreur envoyée au suivi des erreurs (seulement ce que les tests regardent).
export interface ErrorEvent {
  tags: Record<string, string>;
  exception: { values: { type: string; value: string }[] };
}

// Une requête GraphQL vue par la fausse API.
export interface GraphqlCall {
  // Nom de l'opération (« Articles », « Layout »...).
  operationName: string | null;
  // Mot cherché, s'il y en a un.
  q: string | null;
  // Le secret partagé était présent (le serveur du site est reconnu).
  serverKey: boolean;
  // L'adresse d'un visiteur était transmise.
  visitorIp: boolean;
}

// Lecture de l'état de la fausse API.
export async function fakeApiState(request: APIRequestContext): Promise<FakeApiState> {
  const response = await request.get(`${env('FAKE_API_URL')}/__test/etat`);
  return (await response.json()) as FakeApiState;
}

// Dernier identifiant de corrélation reçu par la fausse API.
export async function lastRequestId(request: APIRequestContext): Promise<string | null> {
  return (await fakeApiState(request)).lastRequestId;
}

// Change le titre d'un article dans la fausse API (le site ne le voit qu'après rafraîchissement).
export async function renameArticle(
  request: APIRequestContext,
  slug: string,
  title: string,
): Promise<void> {
  await ensureOk(
    await request.post(`${env('FAKE_API_URL')}/__test/titre`, { data: { slug, title } }),
    'Renommage',
  );
}

// Remet la fausse API dans son état de départ, puis vide le cache du site : chaque test voit
// les données de départ, même si un build précédent a gardé d'anciennes pages en cache.
export async function resetSite(request: APIRequestContext): Promise<void> {
  // Données de départ.
  await ensureOk(
    await request.post(`${env('FAKE_API_URL')}/__test/reinitialiser`),
    'Réinitialisation',
  );
  // Même appel que celui de l'API après une publication, pour tous les contenus.
  await ensureOk(await revalidate(request), 'Rafraîchissement');
}

// Appelle la route /api/revalidate du site, avec le secret (ou un autre, pour les refus).
export function revalidate(
  request: APIRequestContext,
  secret = env('REVALIDATE_SECRET'),
  contents = [
    'articles',
    'accueil',
    'communiques',
    'reglages',
    'referentiels',
    'audiovisuel',
    'directs',
  ],
) {
  return request.post('/api/revalidate', {
    headers: { authorization: `Bearer ${secret}` },
    data: { contents },
  });
}

// Jeton accepté par la fausse API pour la confirmation et la désinscription.
export const VALID_TOKEN = 'jeton-de-test-valide-0123456789';

// Change le statut d'un direct dans la fausse API, comme le ferait la régie (début, fin...).
export async function setLiveStatus(
  request: APIRequestContext,
  slug: string,
  status: string,
): Promise<void> {
  await ensureOk(
    await request.post(`${env('FAKE_API_URL')}/__test/direct`, { data: { slug, status } }),
    'Statut du direct',
  );
}

// Remplace le lecteur YouTube par une petite page locale : les tests ne dépendent pas d'Internet,
// et la page de remplacement est elle-même accessible (axe contrôle aussi les cadres).
export async function stubYouTube(page: Page): Promise<void> {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="fr"><head><title>Lecteur simulé</title></head><body><main><p>Lecteur YouTube simulé</p></main></body></html>',
    }),
  );
}
