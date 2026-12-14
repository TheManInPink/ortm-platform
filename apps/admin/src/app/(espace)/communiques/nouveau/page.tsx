// Création d'un communiqué du Conseil des ministres.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { CommuniqueForm } from '../../../../components/communique-form';
import { linkClass } from '../../../../components/styles';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Personne connectée.
import { requireActor } from '../../../../lib/server/api';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Nouveau communiqué' };

// Page.
export default async function NewCommuniquePage() {
  // Personne connectée, qui doit pouvoir gérer les communiqués.
  const me = await requireActor();
  if (!can(toActor(me), 'communique:manage'))
    return <AccessDenied permission="communique:manage" />;
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/communiques" className={linkClass}>
          ← Communiqués
        </Link>
      </p>
      <h1 className="mt-4 mb-8 text-3xl font-bold text-encre">Nouveau communiqué</h1>
      <CommuniqueForm />
    </main>
  );
}
