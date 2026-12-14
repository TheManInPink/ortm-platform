// Fiche d'un communiqué : statut, adresse publique et formulaire de modification.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404 de Next.js.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { CommuniqueForm } from '../../../../components/communique-form';
import { PublicationBadge } from '../../../../components/publication-badge';
import { linkClass, successClass } from '../../../../components/styles';
// Libellés et acteur.
import { formatDateTime, toActor } from '../../../../lib/labels';
// Identifiant bien formé.
import { isUuid, type SearchParams } from '../../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Forme de la réponse.
import type { AdminCommunique } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Communiqué' };

// Propriétés reçues de Next.js.
interface CommuniquePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}

// Page.
export default async function CommuniquePage({ params, searchParams }: CommuniquePageProps) {
  // Identifiant mal formé : inutile d'appeler l'API.
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Personne connectée, qui doit pouvoir gérer les communiqués.
  const me = await requireActor();
  if (!can(toActor(me), 'communique:manage'))
    return <AccessDenied permission="communique:manage" />;
  // Communiqué, quel que soit son statut (404 s'il n'existe pas).
  const communique = await serverApi<AdminCommunique>(`/admin/communiques/${id}`);
  // Arrivée juste après la création.
  const created = (await searchParams)['enregistre'] === '1';
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/communiques" className={linkClass}>
          ← Communiqués
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">{communique.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-3 text-encre-douce">
        <PublicationBadge status={communique.status} />
        <span>Modifié le {formatDateTime(communique.updatedAt)}</span>
      </p>
      {created && (
        <p role="status" className={`mt-4 ${successClass}`}>
          Communiqué créé.
        </p>
      )}
      <div className="mt-8">
        {/* Après un enregistrement, le formulaire repart lui-même de la réponse de l'API. */}
        <CommuniqueForm communique={communique} />
      </div>
    </main>
  );
}
