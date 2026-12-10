// Mon compte : identité, rôle, et état de la sécurité (mot de passe, double authentification).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Style des liens.
import { linkClass } from '../../../components/styles';
// Libellé du rôle.
import { roleLabel } from '../../../lib/labels';
// Profil.
import { requireActor } from '../../../lib/server/api';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Mon compte' };

// Page.
export default async function AccountPage() {
  // Personne connectée.
  const me = await requireActor();
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Mon compte</h1>
      {/* Identité. */}
      <dl className="mt-6 grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="font-semibold">Nom</dt>
        <dd>{me.displayName}</dd>
        <dt className="font-semibold">Nom d’utilisateur</dt>
        <dd>{me.username}</dd>
        <dt className="font-semibold">Adresse électronique</dt>
        <dd>{me.email}</dd>
        <dt className="font-semibold">Rôle</dt>
        <dd>{roleLabel(me.role)}</dd>
        <dt className="font-semibold">Double authentification</dt>
        <dd>{me.mfaEnabled ? 'Active' : 'Inactive'}</dd>
      </dl>
      {/* Actions de sécurité. */}
      <ul className="mt-8 space-y-2">
        <li>
          <Link href="/compte/mot-de-passe" className={linkClass}>
            Changer mon mot de passe
          </Link>
        </li>
        {!me.mfaEnabled && (
          <li>
            <Link href="/compte/double-authentification" className={linkClass}>
              Activer la double authentification
            </Link>
          </li>
        )}
      </ul>
    </main>
  );
}
