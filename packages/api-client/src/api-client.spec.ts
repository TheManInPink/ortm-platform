// Tests du client typé. Une partie des vérifications se fait à la compilation (cible typecheck) :
// les lignes marquées @ts-expect-error doivent rester des erreurs de type.

// Élément testé.
import { checkApiHealth, createApiClient, type Gql, type Sorts } from './index.js';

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

  // Le schéma GraphQL déclare « sort » comme texte : le type vient du contrat OpenAPI.
  it('type le tri des requêtes GraphQL avec la liste du contrat', () => {
    // Toutes les valeurs permises pour les articles sont acceptées.
    const allowed = ['recent', 'ancien', 'titre', 'pertinence'] satisfies Sorts['articles'][];
    expect(allowed).toHaveLength(4);
    // Variables d'une requête « articles », avec un tri vérifié.
    const sort: Sorts['articles'] = 'titre';
    const variables: Gql.QueryArticlesArgs = { sort };
    expect(variables.sort).toBe('titre');
    // Chaque liste accepte au moins une valeur : aucun type n'est vide.
    const examples = {
      articles: 'recent',
      newscasts: 'recent',
      programs: 'ordre',
      documents: 'titre',
      communiques: 'ancien',
      replays: 'ancien',
    } satisfies Sorts;
    expect(Object.keys(examples)).toHaveLength(6);
    // Fonction jamais exécutée : seule sa compilation compte.
    const neverCalled = () => {
      // @ts-expect-error : les journaux ne se trient pas par titre.
      const wrong: Sorts['newscasts'] = 'titre';
      // @ts-expect-error : ce tri n'existe pas pour les documents.
      const unknown: Sorts['documents'] = 'popularite';
      // On renvoie les deux pour éviter l'avertissement « variable inutilisée ».
      return [wrong, unknown];
    };
    // La fonction existe bien.
    expect(typeof neverCalled).toBe('function');
  });
});

// État de l'API, affiché par les deux fronts.
describe('checkApiHealth', () => {
  // Cas normal.
  it('renvoie « ok » quand l’API répond 200 et transmet l’identifiant de requête', async () => {
    // L'API répond qu'elle est prête.
    const { client, requests } = clientWithFakeFetch({ status: 'ok' });
    // Vérification avec un identifiant de corrélation.
    const health = await checkApiHealth(client, { requestId: 'req-12345678' });
    // L'API est prête.
    expect(health).toBe('ok');
    // La bonne route a été appelée, avec l'identifiant.
    expect(new URL(requests[0]?.url ?? '').pathname).toBe('/api/v1/health/ready');
    expect(requests[0]?.headers.get('x-request-id')).toBe('req-12345678');
  });

  // La base de données ne répond pas.
  it('renvoie « unavailable » quand l’API répond 503', async () => {
    // L'API signale qu'elle n'est pas prête.
    const { client } = clientWithFakeFetch({ code: 'INDISPONIBLE' }, 503);
    // Résultat attendu.
    expect(await checkApiHealth(client)).toBe('unavailable');
  });

  // Le serveur est éteint ou injoignable.
  it('renvoie « unavailable » sans lever d’erreur quand le réseau échoue', async () => {
    // Faux fetch qui échoue comme un serveur éteint.
    const client = createApiClient({
      baseUrl: 'http://api.test',
      fetch: async () => {
        // Même erreur que fetch quand la connexion est refusée.
        throw new TypeError('fetch failed');
      },
    });
    // Aucune exception : juste l'état « unavailable ».
    expect(await checkApiHealth(client)).toBe('unavailable');
  });
});
