// Page d'accueil provisoire du back-office : elle montre que le back-office et l'API
// communiquent. La connexion et le parcours de rédaction arriveront à l'étape 3.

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
      <h1 className="text-3xl font-bold text-encre">Back-office de l’ORTM</h1>
      <p className="mt-4 max-w-prose text-encre-douce">
        Cet espace servira à la rédaction, à la relecture et à la régie des directs. La connexion
        sera bientôt disponible.
      </p>
      <div className="mt-8">
        <ApiStatus status={status} />
      </div>
    </main>
  );
}
