// Fiche d'un document de la Direction : type, statut et formulaire de modification.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404 de Next.js.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../../components/access-denied';
import { DocumentForm } from '../../../../components/document-form';
import { PublicationBadge } from '../../../../components/publication-badge';
import { linkClass, successClass } from '../../../../components/styles';
// Libellés et acteur.
import { DOCUMENT_TYPE_LABELS, formatDateTime, toActor } from '../../../../lib/labels';
// Identifiant bien formé.
import { isUuid, type SearchParams } from '../../../../lib/list-params';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { AdminDocument, Region } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Document de la Direction' };

// Propriétés reçues de Next.js.
interface DocumentPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}

// Page.
export default async function DocumentPage({ params, searchParams }: DocumentPageProps) {
  // Identifiant mal formé : inutile d'appeler l'API.
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Personne connectée, qui doit pouvoir gérer les documents.
  const me = await requireActor();
  if (!can(toActor(me), 'document:manage')) return <AccessDenied permission="document:manage" />;
  // Document (404 s'il n'existe pas) et régions, en parallèle.
  const [document, regions] = await Promise.all([
    serverApi<AdminDocument>(`/admin/documents/${id}`),
    serverApi<Region[]>('/regions'),
  ]);
  // Arrivée juste après la création.
  const created = (await searchParams)['enregistre'] === '1';
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/direction" className={linkClass}>
          ← Documents de la Direction
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">{document.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-3 text-encre-douce">
        <span>{DOCUMENT_TYPE_LABELS[document.type]}</span>
        <PublicationBadge status={document.status} />
        <span>Modifié le {formatDateTime(document.updatedAt)}</span>
      </p>
      {created && (
        <p role="status" className={`mt-4 ${successClass}`}>
          Document créé.
        </p>
      )}
      <div className="mt-8">
        <DocumentForm document={document} regions={regions} />
      </div>
    </main>
  );
}
