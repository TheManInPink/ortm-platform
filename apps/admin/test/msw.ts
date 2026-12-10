// Serveur MSW (Mock Service Worker) des tests : il intercepte les appels réseau et répond à la
// place du BFF ou de l'API. Chaque test ajoute les réponses dont il a besoin avec server.use().

// Serveur pour Node.js.
import { setupServer } from 'msw/node';

// Adresse de l'API dans les tests (fixée dans vitest.config.mts).
export const API = 'http://api.test/api/v1';
// Adresse du faux navigateur (jsdom), donc du BFF vu par les composants client.
export const BFF = 'http://localhost:3000';

// Serveur sans réponse par défaut.
export const server = setupServer();
