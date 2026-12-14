// Émissions de télévision et de radio, avec un onglet par chaîne : Tout, ORTM 1, ORTM 2,
// Chaîne 2, Radio Mali et Radio Rurale. Les chaînes et leur ordre viennent de l'API (réglés dans
// le back-office). L'onglet choisi vit dans l'adresse (?chaine=ortm1).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et redirection.
import Link from 'next/link';
import { redirect } from 'next/navigation';
// Composants.
import { ChannelTabs } from '../../components/channel-tabs';
import { Pagination } from '../../components/pagination';
import { ProgramGrid } from '../../components/program-card';
import { container, linkClass, pageTitle } from '../../components/styles';
// Données.
import { getChannels, getPrograms } from '../../lib/data';
// Filtres.
import {
  isCleanSearch,
  parseProgramFilters,
  programsHref,
  type SearchParams,
} from '../../lib/filters';

// Nombre d'émissions par page.
const PAGE_SIZE = 24;

// Propriétés reçues de Next.js.
interface ProgramsPageProps {
  searchParams: Promise<SearchParams>;
}

// Nom de la chaîne choisie, s'il y en a une connue.
async function channelName(slug: string | undefined): Promise<string | null> {
  if (!slug) return null;
  const { channels } = await getChannels();
  return channels.find((channel) => channel.slug === slug)?.name ?? null;
}

// Titre et adresse canonique selon l'onglet.
export async function generateMetadata({ searchParams }: ProgramsPageProps): Promise<Metadata> {
  const filters = parseProgramFilters(await searchParams);
  const name = await channelName(filters.chaine);
  return {
    title: name ? `Émissions de ${name}` : 'Émissions',
    description: 'Les émissions de télévision et de radio de l’ORTM, chaîne par chaîne.',
    alternates: { canonical: programsHref(filters) },
  };
}

// Composant serveur.
export default async function ProgramsPage({ searchParams }: ProgramsPageProps) {
  // Onglet et page lus dans l'adresse.
  const params = await searchParams;
  const filters = parseProgramFilters(params);
  // Émissions de l'onglet, et toutes les chaînes pour les onglets.
  const { programs, channels } = await getPrograms({
    page: filters.page,
    pageSize: PAGE_SIZE,
    channel: filters.chaine,
  });
  // Chaîne inconnue (lien ancien, faute de frappe) : retour à l'onglet « Tout ».
  const current = channels.find((channel) => channel.slug === filters.chaine);
  if (filters.chaine && !current) redirect('/emissions');
  // Adresse propre, sinon on y redirige.
  const href = programsHref(filters);
  if (!isCleanSearch(params, href)) redirect(href);
  return (
    <div className={`${container} space-y-6 py-8`}>
      <h1 className={pageTitle}>Émissions</h1>
      {/* Un onglet par chaîne. */}
      <ChannelTabs
        channels={channels}
        current={filters.chaine}
        hrefFor={(chaine) => programsHref({ chaine })}
      />
      <section aria-labelledby="liste-emissions" className="space-y-4">
        <h2 id="liste-emissions" className="text-xl font-bold text-encre">
          {current ? `Émissions de ${current.name}` : 'Toutes les émissions'}
          <span className="font-normal text-encre-douce"> · {programs.total}</span>
        </h2>
        {/* Radio choisie : son direct est sur sa propre page. */}
        {current?.type === 'RADIO' ? (
          <p>
            <Link href={`/radios/${current.slug}`} className={linkClass}>
              Écouter {current.name} en direct
            </Link>
          </p>
        ) : null}
        {programs.items.length > 0 ? (
          <ProgramGrid programs={programs.items} />
        ) : (
          <p>Aucune émission pour l’instant sur cette chaîne.</p>
        )}
        <Pagination
          page={filters.page}
          pageCount={programs.pageCount}
          hrefFor={(page) => programsHref({ ...filters, page })}
        />
      </section>
    </div>
  );
}
