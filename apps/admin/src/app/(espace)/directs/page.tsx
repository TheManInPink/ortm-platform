// Régie des directs : liste des directs (les siens, ou tous avec le droit de gestion), relue
// toutes les 15 secondes pour suivre les statuts, et bouton pour en planifier un nouveau.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Relecture régulière de la page.
import { AutoRefresh } from '../../../components/auto-refresh';
// Pastille de statut.
import { LiveStatusBadge } from '../../../components/live-status-badge';
// Styles communs.
import { linkClass, primaryButton } from '../../../components/styles';
// Libellés, dates et acteur.
import { formatDateTime, toActor } from '../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Formes des réponses.
import type { AdminLive, Page } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Régie des directs' };

// Nombre de directs par page.
const PAGE_SIZE = 20;

// Propriétés reçues de Next.js.
interface LivesPageProps {
  // Paramètre d'URL : page.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Page.
export default async function LivesPage({ searchParams }: LivesPageProps) {
  // Personne connectée.
  const me = await requireActor();
  const actor = toActor(me);
  // Sans le droit de planifier, la régie n'a rien à montrer.
  if (!can(actor, 'live:create'))
    return (
      <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
        <h1 className="text-3xl font-bold text-encre">Régie des directs</h1>
        <p className="mt-4">Votre compte n’a pas accès à la régie des directs.</p>
      </main>
    );
  // Numéro de page lu dans l'adresse (1 par défaut).
  const raw = (await searchParams)['page'];
  const page = Math.max(1, Number.parseInt(typeof raw === 'string' ? raw : '1', 10) || 1);
  // Directs de la page.
  const lives = await serverApi<Page<AdminLive>>('/admin/lives', { page, pageSize: PAGE_SIZE });
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <AutoRefresh intervalMs={15_000} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-encre">Régie des directs</h1>
        <Link href="/directs/nouveau" className={primaryButton}>
          Planifier un direct
        </Link>
      </div>
      <p className="mt-2 text-encre-douce">
        {can(actor, 'live:manage')
          ? 'Tous les directs, du plus récent au plus ancien.'
          : 'Vos directs, du plus récent au plus ancien.'}{' '}
        La liste est relue toutes les 15 secondes.
      </p>
      {lives.items.length === 0 ? (
        <p className="mt-8">Aucun direct pour l’instant.</p>
      ) : (
        <ul className="mt-8 divide-y divide-encre-douce/20" aria-label="Directs">
          {lives.items.map((live) => (
            <li key={live.id} className="flex flex-wrap items-center gap-3 py-3">
              <Link href={`/directs/${live.id}`} className={linkClass}>
                {live.title}
              </Link>
              <LiveStatusBadge status={live.status} />
              <span className="text-sm text-encre-douce">
                {live.channel ? `${live.channel.name} · ` : ''}
                {formatDateTime(live.startedAt ?? live.scheduledStartAt)}
              </span>
              {/* Problème signalé par la vérification automatique. */}
              {live.lastError && (
                <span className="text-sm font-semibold text-rouge-700">
                  Attention : {live.lastError}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Pages précédente et suivante. */}
      {lives.pageCount > 1 && (
        <nav aria-label="Pagination" className="mt-6 flex gap-4">
          {page > 1 && (
            <Link href={`/directs?page=${page - 1}`} className={linkClass}>
              Page précédente
            </Link>
          )}
          <span>
            Page {page} sur {lives.pageCount}
          </span>
          {page < lives.pageCount && (
            <Link href={`/directs?page=${page + 1}`} className={linkClass}>
              Page suivante
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
