// Page d'une radio : son direct, ses émissions et ses derniers replays.
// Le direct est un flux continu réglé dans le back-office : audio simple (balise <audio> du
// navigateur) ou HLS (hls.js, chargé seulement si le navigateur ne sait pas le lire seul). Rien
// ne démarre avant un appui sur lecture.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { LiveGrid } from '../../../components/live-card';
import { MediaPlayer } from '../../../components/players/media-player';
import { ProgramGrid } from '../../../components/program-card';
import { container, linkClass, pageTitle, sectionTitle } from '../../../components/styles';
// Données.
import { getChannels, getRadioContent } from '../../../lib/data';
// Choix du lecteur.
import { planStream } from '../../../lib/players';
// Titre des pages absentes.
import { NOT_FOUND_METADATA } from '../../../lib/seo';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Aucune page construite pendant le build : chacune l'est à sa première visite.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

// Propriétés reçues de Next.js.
interface RadioPageProps {
  params: Promise<{ slug: string }>;
}

// Radio demandée, ou null (chaîne inconnue ou de télévision).
async function findRadio(slug: string) {
  const { channels } = await getChannels();
  return channels.find((channel) => channel.slug === slug && channel.type === 'RADIO') ?? null;
}

// Titre et adresse canonique.
export async function generateMetadata({ params }: RadioPageProps): Promise<Metadata> {
  const radio = await findRadio((await params).slug);
  if (!radio) return NOT_FOUND_METADATA;
  return {
    title: `${radio.name} en direct`,
    description: radio.description || `Écoutez ${radio.name} en direct et ses émissions.`,
    alternates: { canonical: `/radios/${radio.slug}` },
  };
}

// Composant serveur.
export default async function RadioPage({ params }: RadioPageProps) {
  const radio = await findRadio((await params).slug);
  if (!radio) notFound();
  // Émissions et replays de la radio.
  const { programs, replays } = await getRadioContent(radio.slug);
  // Lecteur du direct, s'il y a un flux.
  const plan = planStream(radio.streamUrl, radio.streamKind);
  // Les émissions de la radio, pour réécouter quand le direct ne répond pas.
  const replayHref = `/emissions?chaine=${radio.slug}`;
  return (
    <div className={`${container} space-y-10 py-8`}>
      <header className="space-y-3">
        <h1 className={pageTitle}>{radio.name}</h1>
        {radio.description ? <p className="max-w-3xl text-lg">{radio.description}</p> : null}
      </header>
      {/* Direct. */}
      <section aria-labelledby="direct" className="max-w-2xl space-y-3">
        <h2 id="direct" className={sectionTitle}>
          En direct
        </h2>
        {plan ? (
          <MediaPlayer
            plan={plan}
            title={`${radio.name} en direct`}
            element="audio"
            replayHref={replayHref}
            replayLabel="Réécouter les émissions"
          />
        ) : (
          <p>
            Le direct de {radio.name} n’est pas encore disponible sur le site.{' '}
            <Link href={replayHref} className={linkClass}>
              Réécouter les émissions
            </Link>
          </p>
        )}
      </section>
      {/* Émissions. */}
      <section aria-labelledby="emissions" className="space-y-4">
        <h2 id="emissions" className={sectionTitle}>
          Émissions
          <span className="font-normal text-encre-douce"> · {programs.total}</span>
        </h2>
        {programs.items.length > 0 ? (
          <ProgramGrid programs={programs.items} />
        ) : (
          <p>Aucune émission pour l’instant.</p>
        )}
      </section>
      {/* Replays des directs de la radio, s'il y en a. */}
      {replays.items.length > 0 ? (
        <section aria-labelledby="replays" className="space-y-4">
          <h2 id="replays" className={sectionTitle}>
            Derniers replays
          </h2>
          <LiveGrid lives={replays.items} />
        </section>
      ) : null}
    </div>
  );
}
