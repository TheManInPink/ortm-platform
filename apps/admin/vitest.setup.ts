// Préparation commune des tests du back-office.

// Ajoute à « expect » les vérifications du DOM (toBeInTheDocument, toHaveTextContent...).
import '@testing-library/jest-dom/vitest';
// Serveur MSW partagé par tous les tests.
import { server } from './test/msw';

// Le serveur intercepte toutes les requêtes. Une requête sans réponse prévue fait échouer le
// test : on ne laisse jamais partir un appel réseau par erreur.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
// Chaque test repart des réponses par défaut.
afterEach(() => server.resetHandlers());
// Fermeture à la fin.
afterAll(() => server.close());
