// Page d'accueil provisoire du site public : elle montre que le site et l'API communiquent.
// Le vrai portail (à la une, journaux, articles) sera construit à l'étape 4.

// Lecture des en-têtes de la requête, dont l'identifiant posé par proxy.ts.
import { headers } from 'next/headers';
// Pastille d'état partagée.
import { ApiStatus } from '@ortm/ui';
// Appel à l'API depuis le serveur.
import { getApiHealth } from '../lib/api';

// Composant serveur : l'appel à l'API se fait sur le serveur, à chaque visite.
export default async function HomePage() {
  // Identifiant de corrélation de cette visite.
  const requestId = (await headers()).get('x-request-id') ?? undefined;
  // L'API est-elle prête ?
  const status = await getApiHealth(requestId);
  // Contenu de la page.
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre sm:text-4xl">
        Office de Radio et Télévision du Mali
      </h1>
      <p className="mt-4 max-w-prose text-lg text-encre-douce">
        Le nouveau site de l’ORTM est en préparation. Vous y trouverez bientôt l’actualité, les
        journaux télévisés, les émissions et les directs.
      </p>
      <div className="mt-8">
        <ApiStatus status={status} />
      </div>
    </main>
  );
}
