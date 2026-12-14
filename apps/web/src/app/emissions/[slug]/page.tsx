// Page d'une émission : présentation, puis ses épisodes avec leur lecteur.
// Le lecteur dépend de la chaîne : lecteur audio pour une radio, vidéo pour la télévision (pour
// les fichiers et les flux ; une vidéo YouTube garde toujours le lecteur YouTube).

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne, redirection et page 404.
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
// Composants.
import { Pagination } from '../../../components/pagination';
import { DeferredPlayer } from '../../../components/players/deferred-player';
import { MediaPlayer } from '../../../components/players/media-player';
import { container, linkClass, pageTitle, sectionTitle } from '../../../components/styles';
// Données.
import { getProgram } from '../../../lib/data';
// Filtres (numéro de page) et adresse propre.
import { isCleanSearch, pageNumber, pagedHref, type SearchParams } from '../../../lib/filters';
// Choix du lecteur et durée lisible.
import { formatDuration, planPlayer } from '../../../lib/players';
// Heure de diffusion.
import { formatLiveTime } from '../../../lib/live';
// Champs Open Graph communs et titre des pages absentes.
import { NOT_FOUND_METADATA, OPEN_GRAPH_BASE } from '../../../lib/seo';

// Propriétés reçues de Next.js.
interface ProgramPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

// Titre, description et adresse canonique de l'émission.
export async function generateMetadata({ params }: ProgramPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProgram(slug);
  // Émission absente : la page 404 s'affichera.
  if (!data) return NOT_FOUND_METADATA;
  const { program } = data;
  const path = `/emissions/${program.slug}`;
  return {
    title: program.title,
    description: program.description || `${program.title}, sur ${program.channel.name}.`,
    alternates: { canonical: path },
    openGraph: {
      ...OPEN_GRAPH_BASE,
      type: 'website',
      url: path,
      title: program.title,
      images: program.cover ? [{ url: program.cover.url, alt: program.cover.altText }] : undefined,
    },
  };
}

// Composant serveur.
export default async function ProgramPage({ params, searchParams }: ProgramPageProps) {
  const { slug } = await params;
  // Page des épisodes, et adresse propre (seul « page » est permis).
  const query = await searchParams;
  const page = pageNumber(query['page']);
  const href = pagedHref(`/emissions/${slug}`, page);
  if (!isCleanSearch(query, href)) redirect(href);
  // Émission et épisodes.
  const data = await getProgram(slug, page);
  if (!data) notFound();
  const { program, channels } = data;
  const { episodes } = program;
  // Radio ou télévision ?
  const isRadio =
    channels.find((channel) => channel.slug === program.channel.slug)?.type === 'RADIO';
  return (
    <div className={`${container} space-y-8 py-8`}>
      {/* Présentation. */}
      <header className="space-y-3">
        <p className="text-sm font-bold tracking-wide text-rouge-700 uppercase">
          <Link href={`/emissions?chaine=${program.channel.slug}`} className="hover:underline">
            {program.channel.name}
          </Link>
          {program.isSport ? (
            <>
              {' · '}
              <Link href="/sport" className="hover:underline">
                Sport
              </Link>
            </>
          ) : null}
        </p>
        <h1 className={pageTitle}>{program.title}</h1>
        {program.hostName ? <p className="text-lg">Présentée par {program.hostName}</p> : null}
        {program.region ? (
          <p>
            Région :{' '}
            <Link href={`/regions/${program.region.slug}`} className={linkClass}>
              {program.region.name}
            </Link>
          </p>
        ) : null}
        {program.description ? <p className="max-w-3xl text-lg">{program.description}</p> : null}
        {isRadio ? (
          <p>
            <Link href={`/radios/${program.channel.slug}`} className={linkClass}>
              Écouter {program.channel.name} en direct
            </Link>
          </p>
        ) : null}
      </header>
      {/* Épisodes. */}
      <section aria-labelledby="episodes" className="space-y-4">
        <h2 id="episodes" className={sectionTitle}>
          Épisodes
          <span className="font-normal text-encre-douce"> · {episodes.total}</span>
        </h2>
        {episodes.items.length > 0 ? (
          <ul className="space-y-6">
            {episodes.items.map((episode) => {
              // Lecteur choisi selon la source.
              const plan = planPlayer(episode.player);
              // Durée lisible.
              const duration = formatDuration(episode.durationSec);
              return (
                <li key={episode.id}>
                  <article className="grid gap-4 rounded border border-encre-douce/20 bg-papier p-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <h3 className="text-lg leading-snug font-bold text-encre">{episode.title}</h3>
                      <p className="text-sm text-encre-douce">
                        {episode.airedAt ? `Diffusé le ${formatLiveTime(episode.airedAt)}` : null}
                        {episode.airedAt && duration ? ' · ' : null}
                        {duration}
                      </p>
                      {episode.description ? <p>{episode.description}</p> : null}
                      {/* Transcription, pour les personnes sourdes ou malentendantes. */}
                      {episode.transcript ? (
                        <details className="rounded bg-fond p-3">
                          <summary className="cursor-pointer font-semibold text-vert-700">
                            Lire la transcription
                          </summary>
                          <p className="mt-2 whitespace-pre-line">{episode.transcript}</p>
                        </details>
                      ) : null}
                    </div>
                    {plan ? (
                      <DeferredPlayer
                        label={`${isRadio && plan.type !== 'youtube' ? 'Écouter' : 'Regarder'} : ${episode.title}`}
                      >
                        <MediaPlayer
                          plan={plan}
                          title={episode.title}
                          element={isRadio ? 'audio' : 'video'}
                        />
                      </DeferredPlayer>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>Aucun épisode n’est encore en ligne.</p>
        )}
        <Pagination
          page={page}
          pageCount={episodes.pageCount}
          hrefFor={(number) => pagedHref(`/emissions/${program.slug}`, number)}
        />
      </section>
    </div>
  );
}
