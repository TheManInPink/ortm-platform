// Fausse API minimale pour les tests Playwright des deux fronts.
// Les fronts n'appellent pour l'instant que /api/v1/health/ready. Avec cette fausse API, les
// tests ne dépendent ni de PostgreSQL ni de la vraie API, et on peut simuler une panne.
// Lancement : FAKE_API_PORT=3190 node tools/fake-api.mjs

// Serveur HTTP de Node.js, sans aucune dépendance.
import { createServer } from 'node:http';

// Port d'écoute, choisi par la configuration Playwright.
const port = Number(process.env.FAKE_API_PORT ?? 3190);
// État simulé : la base « répond » ou non.
let ready = true;
// Dernier identifiant de corrélation reçu, pour vérifier qu'il traverse le front.
let lastRequestId = null;

// Envoie une réponse JSON.
function json(response, status, body) {
  // Même type de contenu que la vraie API.
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

// Traitement de chaque requête.
const server = createServer((request, response) => {
  // Sonde appelée par la page d'accueil des fronts.
  if (request.method === 'GET' && request.url === '/api/v1/health/ready') {
    // On garde l'identifiant transmis par le front.
    lastRequestId = request.headers['x-request-id'] ?? null;
    // Réponse identique à celle de la vraie API, en bon état ou en panne.
    return ready
      ? json(response, 200, { status: 'ok' })
      : json(response, 503, { status: 503, code: 'INDISPONIBLE' });
  }
  // Lecture de l'état et du dernier identifiant, réservée aux tests.
  if (request.method === 'GET' && request.url === '/__test/etat') {
    return json(response, 200, { ready, lastRequestId });
  }
  // Simulation d'une panne ou d'un retour à la normale : /__test/etat?ready=false
  if (request.method === 'POST' && request.url?.startsWith('/__test/etat')) {
    // Nouvel état demandé.
    ready = new URL(request.url, 'http://localhost').searchParams.get('ready') !== 'false';
    return json(response, 200, { ready });
  }
  // Toute autre adresse est inconnue.
  return json(response, 404, { status: 404, code: 'INTROUVABLE' });
});

// Écoute seulement sur la machine locale.
server.listen(port, '127.0.0.1', () => {
  // Message lu par la personne qui lance les tests.
  console.log(`Fausse API prête sur http://127.0.0.1:${port}`);
});
