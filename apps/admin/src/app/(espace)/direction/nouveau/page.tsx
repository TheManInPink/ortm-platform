// Création d'un document de la Direction.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { DocumentForm } from '../../../../components/document-form';
import { linkClass } from '../../../../components/styles';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Forme des régions.
import type { Region } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Nouveau document' };

// Page.
export default async function NewDocumentPage() {
  // Personne connectée, qui doit pouvoir gérer les documents.
  const me = await requireActor();
  if (!can(toActor(me), 'document:manage')) return <AccessDenied permission="document:manage" />;
  // Régions proposées.
  const regions = await serverApi<Region[]>('/regions');
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/direction" className={linkClass}>
          ← Documents de la Direction
        </Link>
      </p>
      <h1 className="mt-4 mb-8 text-3xl font-bold text-encre">Nouveau document</h1>
      <DocumentForm regions={regions} />
    </main>
  );
}
