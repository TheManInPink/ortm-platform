// Carte d'une émission dans une liste : visuel, chaîne, titre, animation et région.

// Lien interne de Next.js.
import Link from 'next/link';
// Type de l'émission, généré depuis la requête GraphQL.
import type { ProgramCardFragment } from '@ortm/api-client';

// Propriétés.
export interface ProgramCardProps {
  // Émission affichée.
  program: ProgramCardFragment;
  // Niveau du titre, selon la hiérarchie de la page.
  headingLevel?: 'h2' | 'h3';
}

// Composant serveur.
export function ProgramCard({ program, headingLevel = 'h3' }: ProgramCardProps) {
  // Balise du titre.
  const Heading = headingLevel;
  return (
    // « relative » : le lien du titre couvre toute la carte.
    <article className="relative flex h-full flex-col overflow-hidden rounded border border-encre-douce/20 bg-papier">
      {program.cover ? (
        // Image servie par l'API : son adresse n'est connue qu'au rendu.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={program.cover.url}
          alt={program.cover.altText}
          width={640}
          height={360}
          loading="lazy"
          className="aspect-video w-full object-cover"
        />
      ) : null}
      <div className="flex flex-1 flex-col gap-1 p-4">
        {/* Chaîne, en petites capitales rouges comme les rubriques des articles. */}
        <p className="text-sm font-bold tracking-wide text-rouge-700 uppercase">
          {program.channel.name}
          {program.isSport ? ' · Sport' : null}
        </p>
        <Heading className="text-lg leading-snug font-bold text-encre">
          <Link
            href={`/emissions/${program.slug}`}
            className="hover:text-vert-700 hover:underline after:absolute after:inset-0"
          >
            {program.title}
          </Link>
        </Heading>
        {program.hostName ? (
          <p className="text-sm text-encre-douce">Avec {program.hostName}</p>
        ) : null}
        {program.region ? (
          <p className="text-sm text-encre-douce">Région : {program.region.name}</p>
        ) : null}
      </div>
    </article>
  );
}

// Grille d'émissions, d'une à trois colonnes selon la largeur de l'écran.
export function ProgramGrid({
  programs,
  headingLevel,
}: {
  programs: readonly ProgramCardFragment[];
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {programs.map((program) => (
        <li key={program.id}>
          <ProgramCard program={program} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
