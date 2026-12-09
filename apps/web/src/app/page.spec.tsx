// Tests de la page d'accueil avec React Testing Library. L'API et les en-têtes de Next.js
// sont simulés : le test ne dépend d'aucun serveur.

// Rendu et requêtes accessibles.
import { render, screen } from '@testing-library/react';
// Page testée.
import HomePage from './page';
// Fonction simulée ci-dessous.
import { getApiHealth } from '../lib/api';

// Simulation de l'appel à l'API.
vi.mock('../lib/api', () => ({ getApiHealth: vi.fn() }));
// Simulation des en-têtes : la requête porte l'identifiant posé par proxy.ts.
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-request-id': 'id-de-test-1234' }),
}));

// Raccourci typé vers la fonction simulée.
const health = vi.mocked(getApiHealth);

// Page d'accueil.
describe('page d’accueil du site', () => {
  // Chaque test part d'une simulation vierge.
  beforeEach(() => health.mockReset());

  // Cas normal.
  it('affiche le titre et indique que l’API répond', async () => {
    // L'API est prête.
    health.mockResolvedValue('ok');
    // Composant serveur asynchrone : on attend son résultat, puis on l'affiche.
    render(await HomePage());
    // Titre principal.
    expect(
      screen.getByRole('heading', { level: 1, name: 'Office de Radio et Télévision du Mali' }),
    ).toBeInTheDocument();
    // Message d'état.
    expect(screen.getByRole('status')).toHaveTextContent('L’API répond normalement.');
    // L'identifiant de la visite est bien transmis à l'API.
    expect(health).toHaveBeenCalledWith('id-de-test-1234');
  });

  // Cas d'erreur.
  it('reste affichée et prévient quand l’API ne répond pas', async () => {
    // L'API est en panne.
    health.mockResolvedValue('unavailable');
    // Rendu.
    render(await HomePage());
    // La page s'affiche quand même, avec un message clair.
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('L’API ne répond pas pour le moment.');
  });
});
