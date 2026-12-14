// Carte d'un direct ou d'un replay : vignette, statut, titre, chaîne et date.
// Le lien mène toujours à la même adresse /directs/<slug>, avant, pendant et après le direct.

// Lien interne de Next.js.
import Link from 'next/link';
// Type du direct, généré depuis la requête GraphQL.
import type { LiveCardFragment } from '@ortm/api-client';
// Étiquettes des statuts et phrase de date.
import { LIVE_BADGES, liveTimeline } from '../lib/live';

// Propriétés.
export interface LiveCardProps {
  // Direct affiché.
  live: LiveCardFragment;
  // Niveau du titre, selon la hiérarchie de la page.
  headingLevel?: 'h2' | 'h3';
}

// Composant serveur.
export function LiveCard({ live, headingLevel = 'h3' }: LiveCardProps) {
  // Balise du titre.
  const Heading = headingLevel;
  // Étiquette du statut.
  const badge = LIVE_BADGES[live.status];
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded border border-encre-douce/20 bg-papier">
      {live.thumbnail ? (
        // Image servie par l'API : son adresse n'est connue qu'au rendu.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={live.thumbnail.url}
          alt={live.thumbnail.altText}
          width={640}
          height={360}
          loading="lazy"
          className="aspect-video w-full object-cover"
        />
      ) : null}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p>
          <span className={`rounded px-2 py-0.5 text-xs font-black uppercase ${badge.className}`}>
            {badge.label}
          </span>
        </p>
        <Heading className="text-lg leading-snug font-bold text-encre">
          <Link
            href={`/directs/${live.slug}`}
            className="hover:text-vert-700 hover:underline after:absolute after:inset-0"
          >
            {live.title}
          </Link>
        </Heading>
        <p className="text-sm text-encre-douce">
          {live.channel ? `${live.channel.name} · ` : null}
          {liveTimeline(live)}
        </p>
      </div>
    </article>
  );
}

// Grille de directs.
export function LiveGrid({
  lives,
  headingLevel,
}: {
  lives: readonly LiveCardFragment[];
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {lives.map((live) => (
        <li key={live.id}>
          <LiveCard live={live} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
