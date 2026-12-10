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

// Réponse retenue jusqu'au signal du test, pour vérifier l'état d'un formulaire pendant l'envoi.
// Un simple délai ne suffit pas : sur une machine chargée, la réponse peut arriver avant la
// vérification, et le test échoue au hasard.
export function holdResponse(): { held: Promise<void>; release: () => void } {
  // Fonction qui libère la réponse, remplie par la promesse.
  let release: () => void = () => undefined;
  // Promesse que le faux serveur attend avant de répondre.
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { held, release };
}
