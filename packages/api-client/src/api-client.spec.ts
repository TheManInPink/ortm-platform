// Tests du client typé. Une partie des vérifications se fait à la compilation (cible typecheck) :
// les lignes marquées @ts-expect-error doivent rester des erreurs de type.

// Élément testé.
import { createApiClient, type Gql } from './index.js';

// Construit un client dont les appels réseau sont simulés.
function clientWithFakeFetch(body: unknown, status = 200) {
  // Requêtes reçues.
  const requests: Request[] = [];
  // Faux fetch : mémorise la requête et renvoie une réponse JSON.
  const fakeFetch = async (request: Request) => {
    // On garde la requête pour les vérifications.
    requests.push(request);
    // Réponse simulée.
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
  // Client branché sur le faux fetch.
  const client = createApiClient({ baseUrl: 'http://api.test', fetch: fakeFetch });
  // Les deux, pour le test.
  return { client, requests };
}

// Appels REST.
describe('client REST', () => {
  // Paramètres d'URL.
  it('construit l’adresse avec les paramètres typés', async () => {
    // Client simulé.
    const { client, requests } = clientWithFakeFetch({ items: [], total: 0 });
    // Appel avec un tri autorisé.
    await client.GET('/api/v1/articles', { params: { query: { sort: 'titre', pageSize: 5 } } });
    // L'adresse contient bien les paramètres.
    const url = new URL(requests[0]?.url ?? '');
    expect(url.pathname).toBe('/api/v1/articles');
    expect(url.searchParams.get('sort')).toBe('titre');
    expect(url.searchParams.get('pageSize')).toBe('5');
  });

  // Paramètres de chemin.
  it('remplace les paramètres du chemin', async () => {
    // Client simulé.
    const { client, requests } = clientWithFakeFetch({});
    // Appel avec un identifiant d'URL.
    await client.GET('/api/v1/articles/{slug}', { params: { path: { slug: 'festival' } } });
    // Le chemin final.
    expect(new URL(requests[0]?.url ?? '').pathname).toBe('/api/v1/articles/festival');
  });

  // Erreurs.
  it('renvoie l’erreur problem+json sans lever d’exception', async () => {
    // Réponse 404 de l'API.
    const problem = { status: 404, code: 'INTROUVABLE', detail: 'Article introuvable' };
    const { client } = clientWithFakeFetch(problem, 404);
    // Appel.
    const result = await client.GET('/api/v1/articles/{slug}', {
      params: { path: { slug: 'absent' } },
    });
    // L'erreur est rendue dans « error », la donnée est absente.
    expect(result.response.status).toBe(404);
    expect(result.error).toMatchObject({ code: 'INTROUVABLE' });
    expect(result.data).toBeUndefined();
  });

  // Vérifications faites par TypeScript (cible typecheck).
  it('refuse à la compilation les appels qui ne respectent pas le contrat', () => {
    // Client simulé.
    const { client } = clientWithFakeFetch({});
    // Fonction jamais exécutée : seule sa compilation compte.
    const neverCalled = () => {
      // @ts-expect-error : ce tri n'existe pas dans le contrat.
      void client.GET('/api/v1/articles', { params: { query: { sort: 'popularite' } } });
      // @ts-expect-error : cette route n'existe pas.
      void client.GET('/api/v1/inconnu');
    };
    // La fonction existe bien.
    expect(typeof neverCalled).toBe('function');
  });
});

// Types GraphQL.
describe('types GraphQL', () => {
  // Types générés depuis schema.graphql.
  it('expose les types du schéma, dont les réglages du site', () => {
    // Objet conforme au type généré.
    const settings: Gql.Settings = {
      __typename: 'Settings',
      siteName: 'Office de Radio et Télévision du Mali',
      logoUrl: null,
      communiquePhotoUrl: null,
      address: null,
      phone: '+223 20 21 20 19',
      email: null,
      facebook: null,
      x: null,
      youtube: null,
      copyrightYear: 2026,
    };
    // Valeur attendue.
    expect(settings.copyrightYear).toBe(2026);
  });
});
