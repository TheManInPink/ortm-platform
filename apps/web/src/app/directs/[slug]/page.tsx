// Page d'un direct, qui devient la page de son replay à la même adresse.
// - Annoncé : la date de début, et la page se relit seule pour montrer le lecteur à l'heure.
// - En cours : le lecteur YouTube (youtube-nocookie.com), sans lecture automatique.
// - Terminé : « Le replay est en cours de préparation », puis le lecteur du replay.
// Le cache de la page dure 30 secondes au plus, et l'API le vide à chaque changement de statut.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { LiveRefresher } from '../../../components/live-refresher';
import { MediaPlayer } from '../../../components/players/media-player';
import { StreamUnavailable } from '../../../components/players/stream-unavailable';
import { container, linkClass, pageTitle } from '../../../components/styles';
// Données.
import { getLive, REVALIDATE_LIVE } from '../../../lib/data';
// Statuts, étiquettes et dates.
import { isChanging, isReplay, LIVE_BADGES, liveTimeline } from '../../../lib/live';
// Choix du lecteur.
import { planPlayer } from '../../../lib/players';
// Champs Open Graph communs et titre des pages absentes.
import { NOT_FOUND_METADATA, OPEN_GRAPH_BASE } from '../../../lib/seo';

// Durée de vie de la page en cache, en secondes (même valeur que les données).
export const revalidate = 30;

// Aucune page construite pendant le build : chacune l'est à sa première visite.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

// Propriétés reçues de Next.js.
interface LivePageProps {
  params: Promise<{ slug: string }>;
}

// Titre, description et carte de partage.
export async function generateMetadata({ params }: LivePageProps): Promise<Metadata> {
  const live = await getLive((await params).slug);
  if (!live) return NOT_FOUND_METADATA;
  const path = `/directs/${live.slug}`;
  // Le titre dit si c'est un direct ou un replay.
  const title = isReplay(live.status) ? `Replay : ${live.title}` : `Direct : ${live.title}`;
  return {
    title,
    description: live.description || liveTimeline(live),
    alternates: { canonical: path },
    openGraph: {
      ...OPEN_GRAPH_BASE,
      type: 'video.other',
      url: path,
      title,
      images: live.thumbnail
        ? [{ url: live.thumbnail.url, alt: live.thumbnail.altText }]
        : undefined,
    },
  };
}

// Composant serveur.
export default async function LivePage({ params }: LivePageProps) {
  const live = await getLive((await params).slug);
  // Direct inconnu, annulé ou en test privé.
  if (!live) notFound();
  // Lecteur, quand il y a quelque chose à voir.
  const plan = planPlayer(live.player);
  // Étiquette du statut.
  const badge = LIVE_BADGES[live.status];
  return (
    <div className={`${container} space-y-6 py-8`}>
      {/* Suit le direct tant que son statut peut changer. */}
      <LiveRefresher active={isChanging(live.status)} intervalMs={REVALIDATE_LIVE * 1000} />
      <header className="space-y-3">
        <p>
          <span className={`rounded px-2 py-1 text-sm font-black uppercase ${badge.className}`}>
            {badge.label}
          </span>
        </p>
        <h1 className={pageTitle}>{live.title}</h1>
        <p className="text-encre-douce">
          {live.channel ? `${live.channel.name} · ` : null}
          {liveTimeline(live)}
        </p>
      </header>
      <div className="max-w-4xl space-y-4">
        {plan ? (
          // Direct en cours ou replay disponible.
          <MediaPlayer
            plan={plan}
            title={live.title}
            element="video"
            poster={live.thumbnail?.url}
            replayHref="/directs#replays"
          />
        ) : live.status === 'EN_DIRECT' ? (
          // En direct, mais sans lecteur : le flux ne répond pas encore.
          <StreamUnavailable replayHref="/directs#replays" />
        ) : (
          // Annonce, replay en préparation ou momentanément indisponible : le message de l'API.
          <p role="status" className="rounded border border-encre-douce/30 bg-papier p-4 text-lg">
            {live.notice ?? 'Le lecteur n’est pas disponible.'}
          </p>
        )}
        {live.description ? (
          <p className="text-lg whitespace-pre-line">{live.description}</p>
        ) : null}
        <p>
          <Link href="/directs" className={linkClass}>
            Tous les directs et replays
          </Link>
        </p>
      </div>
    </div>
  );
}
