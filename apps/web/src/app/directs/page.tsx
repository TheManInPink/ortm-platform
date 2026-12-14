// Page des directs : ce qui passe en ce moment, ce qui est annoncé, puis les replays.
// Un direct garde la même adresse du début à la fin : il passe simplement d'une section à
// l'autre. La page se relit seule tant qu'un direct est en cours ou annoncé.

// Types des métadonnées.
import type { Metadata } from 'next';
// Redirection.
import { redirect } from 'next/navigation';
// Composants.
import { LiveGrid } from '../../components/live-card';
import { LiveRefresher } from '../../components/live-refresher';
import { Pagination } from '../../components/pagination';
import { container, pageTitle, sectionTitle } from '../../components/styles';
// Données.
import { getLives } from '../../lib/data';
// Numéro de page et adresse propre.
import { isCleanSearch, pageNumber, pagedHref, type SearchParams } from '../../lib/filters';

// Titre et adresse canonique.
export const metadata: Metadata = {
  title: 'Directs et replays',
  description: 'Les directs de l’ORTM en ce moment, ceux qui sont annoncés, et tous les replays.',
  alternates: { canonical: '/directs' },
};

// Propriétés reçues de Next.js.
interface LivesPageProps {
  searchParams: Promise<SearchParams>;
}

// Composant serveur.
export default async function LivesPage({ searchParams }: LivesPageProps) {
  // Page des replays, et adresse propre.
  const params = await searchParams;
  const page = pageNumber(params['page']);
  const href = pagedHref('/directs', page);
  if (!isCleanSearch(params, href)) redirect(href);
  // Directs en cours et annoncés, et une page de replays.
  const { lives, replays } = await getLives(page);
  // En cours.
  const onAir = lives.items.filter((live) => live.status === 'EN_DIRECT');
  // Annoncés, du plus proche au plus lointain.
  const upcoming = lives.items
    .filter((live) => live.status !== 'EN_DIRECT')
    .sort((a, b) => a.scheduledStartAt.localeCompare(b.scheduledStartAt));
  return (
    <div className={`${container} space-y-10 py-8`}>
      <h1 className={pageTitle}>Directs et replays</h1>
      {/* Relecture régulière tant que quelque chose peut changer. */}
      <LiveRefresher active={lives.items.length > 0} intervalMs={60_000} />
      {/* En ce moment. */}
      <section aria-labelledby="en-direct" className="space-y-4">
        <h2 id="en-direct" className={sectionTitle}>
          En direct
        </h2>
        {onAir.length > 0 ? <LiveGrid lives={onAir} /> : <p>Aucun direct en ce moment.</p>}
      </section>
      {/* Annoncés. */}
      {upcoming.length > 0 ? (
        <section aria-labelledby="a-venir" className="space-y-4">
          <h2 id="a-venir" className={sectionTitle}>
            À venir
          </h2>
          <LiveGrid lives={upcoming} />
        </section>
      ) : null}
      {/* Replays : un direct y apparaît dès sa fin. */}
      <section aria-labelledby="replays" className="space-y-4">
        <h2 id="replays" className={sectionTitle}>
          Replays
          <span className="font-normal text-encre-douce"> · {replays.total}</span>
        </h2>
        {replays.items.length > 0 ? (
          <LiveGrid lives={replays.items} />
        ) : (
          <p>Aucun replay pour l’instant.</p>
        )}
        <Pagination
          page={page}
          pageCount={replays.pageCount}
          hrefFor={(number) => pagedHref('/directs', number)}
        />
      </section>
    </div>
  );
}
