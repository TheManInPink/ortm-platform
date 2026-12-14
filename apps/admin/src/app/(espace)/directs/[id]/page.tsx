// Régie d'un direct : état, clé de diffusion, commandes et alerte des 12 heures.
// L'API vérifie que la personne peut consulter ce direct (le sien, ou tous avec live:manage).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Page 404 de Next.js.
import { notFound } from 'next/navigation';
// Vérification des permissions et format des identifiants.
import { can, idSchema } from '@ortm/domain';
// Régie.
import { LiveControlRoom } from '../../../../components/live-control-room';
// Style des liens.
import { linkClass } from '../../../../components/styles';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { AdminLive } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Régie d’un direct' };

// Propriétés reçues de Next.js.
interface LivePageProps {
  // Identifiant du direct.
  params: Promise<{ id: string }>;
}

// Page.
export default async function LivePage({ params }: LivePageProps) {
  // Identifiant mal formé : page introuvable, sans appeler l'API.
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();
  // Personne connectée.
  const me = await requireActor();
  const actor = toActor(me);
  // Sans le droit de planifier, pas de régie.
  if (!can(actor, 'live:create')) notFound();
  // État du direct.
  const live = await serverApi<AdminLive>(`/admin/lives/${id}`);
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/directs" className={linkClass}>
          ← Régie des directs
        </Link>
      </p>
      <h1 className="mt-4 mb-8 text-3xl font-bold text-encre">{live.title}</h1>
      <LiveControlRoom
        initialLive={live}
        canOperate={can(actor, 'live:operate')}
        serverNow={Date.now()}
      />
    </main>
  );
}
