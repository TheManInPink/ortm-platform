// Commandes envoyées à la fausse API (tools/fake-api.mjs) pendant les tests.

// Client HTTP fourni par Playwright.
import type { APIRequestContext } from '@playwright/test';

// Adresse de la fausse API, fixée dans playwright.config.mts.
function fakeApiUrl(): string {
  // Sans cette variable, les tests ne sauraient pas où envoyer leurs commandes.
  const url = process.env['FAKE_API_URL'];
  if (!url) throw new Error('FAKE_API_URL manque : lancez les tests avec playwright.config.mts');
  return url;
}

// Simule une panne de l'API (false) ou son retour à la normale (true).
export async function setApiReady(request: APIRequestContext, ready: boolean): Promise<void> {
  // Commande réservée aux tests.
  const response = await request.post(`${fakeApiUrl()}/__test/etat?ready=${ready}`);
  // La fausse API doit avoir pris la commande en compte.
  if (!response.ok()) throw new Error(`La fausse API a répondu ${response.status()}`);
}

// Dernier identifiant de corrélation reçu par la fausse API.
export async function lastRequestId(request: APIRequestContext): Promise<string | null> {
  // Lecture de l'état.
  const response = await request.get(`${fakeApiUrl()}/__test/etat`);
  // Corps de la réponse.
  const body = (await response.json()) as { lastRequestId: string | null };
  return body.lastRequestId;
}

// Erreurs reçues par le faux GlitchTip (étiquettes, nom et message).
export async function errorEvents(
  request: APIRequestContext,
): Promise<{ tags: Record<string, string>; exception: unknown }[]> {
  const response = await request.get(`${fakeApiUrl()}/__test/etat`);
  const body = (await response.json()) as {
    errorEvents: { tags: Record<string, string>; exception: unknown }[];
  };
  return body.errorEvents;
}
