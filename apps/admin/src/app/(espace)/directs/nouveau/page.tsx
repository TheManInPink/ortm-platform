// Planification d'un direct. Le direct est créé chez YouTube par l'API, puis sa régie s'ouvre.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Formulaire.
import { LivePlanForm } from '../../../../components/live-plan-form';
// Style des liens.
import { linkClass } from '../../../../components/styles';
// Acteur.
import { toActor } from '../../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../../lib/server/api';
// Formes des réponses.
import type { Channel } from '../../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Planifier un direct' };

// Page.
export default async function NewLivePage() {
  // Personne connectée.
  const me = await requireActor();
  // Sans le droit de planifier, on l'explique au lieu d'afficher un formulaire refusé à l'envoi.
  if (!can(toActor(me), 'live:create'))
    return (
      <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
        <h1 className="text-3xl font-bold text-encre">Planifier un direct</h1>
        <p className="mt-4">Votre compte n’a pas le droit de planifier des directs.</p>
      </main>
    );
  // Chaînes proposées.
  const channels = await serverApi<Channel[]>('/channels');
  return (
    <main id="contenu" className="mx-auto max-w-3xl px-4 py-12">
      <p>
        <Link href="/directs" className={linkClass}>
          ← Régie des directs
        </Link>
      </p>
      <h1 className="mt-4 text-3xl font-bold text-encre">Planifier un direct</h1>
      <p className="mt-2 mb-8 text-encre-douce">
        Le direct est annoncé tout de suite sur la page des directs du site. Il ne sera diffusé
        qu’après le démarrage depuis la régie.
      </p>
      <LivePlanForm channels={channels} />
    </main>
  );
}
