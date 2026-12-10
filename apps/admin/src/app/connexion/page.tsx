// Page de connexion, seule page ouverte sans session.

// Types des métadonnées.
import type { Metadata } from 'next';
// En-têtes de la requête (identifiant posé par proxy.ts).
import { headers } from 'next/headers';
// Redirection.
import { redirect } from 'next/navigation';
// Pastille d'état de l'API, partagée avec le site public.
import { ApiStatus } from '@ortm/ui';
// Formulaire.
import { LoginForm } from '../../components/login-form';
// État de l'API.
import { getApiHealth } from '../../lib/api';
// Profil sans redirection.
import { findMe } from '../../lib/server/api';
// Adresse de retour sûre.
import { safeNext } from '../../lib/session/session';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Connexion' };

// Propriétés reçues de Next.js.
interface LoginPageProps {
  // Paramètres d'URL, dont « suite » (page demandée avant la connexion).
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Page.
export default async function LoginPage({ searchParams }: LoginPageProps) {
  // Page où aller ensuite, limitée au back-office.
  const suite = (await searchParams)['suite'];
  const next = safeNext(typeof suite === 'string' ? suite : null);
  // Déjà connecté : inutile de rester ici.
  if (await findMe()) redirect(next);
  // Identifiant de corrélation de cette visite.
  const requestId = (await headers()).get('x-request-id') ?? undefined;
  // L'API est-elle prête ? Utile pour comprendre un échec de connexion.
  const status = await getApiHealth(requestId);
  return (
    <main id="contenu" className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Connexion</h1>
      <p className="mt-2 text-encre-douce">
        Espace réservé à la rédaction et à la régie de l’ORTM.
      </p>
      <LoginForm next={next} />
      <div className="mt-8">
        <ApiStatus status={status} />
      </div>
    </main>
  );
}
