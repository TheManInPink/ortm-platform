// Un communiqué du Conseil des ministres : titre, date de la séance et pièce jointe.

// Lien interne.
import Link from 'next/link';
// Type du communiqué, généré depuis la requête GraphQL.
import type { CommuniqueCardFragment } from '@ortm/api-client';
// Mises en forme.
import { fileKind, formatDay, formatSize } from '../lib/format';
// Style des liens.
import { linkClass } from './styles';

// Propriétés.
export interface CommuniqueItemProps {
  // Communiqué.
  communique: CommuniqueCardFragment;
  // Adresse publique de l'API, où se trouvent les pièces jointes.
  apiUrl: string;
  // Niveau du titre, selon l'endroit de la page.
  headingLevel?: 'h3' | 'h2';
}

// Composant serveur.
export function CommuniqueItem({ communique, apiUrl, headingLevel = 'h3' }: CommuniqueItemProps) {
  // Balise du titre.
  const Heading = headingLevel;
  return (
    <article className="space-y-1">
      {/* Le titre mène à la page du communiqué, qui montre aussi son texte. */}
      <Heading className="font-bold text-encre">
        <Link
          href={`/communiques/${communique.slug}`}
          className="text-encre underline-offset-2 hover:text-vert-700 hover:underline"
        >
          {communique.title}
        </Link>
      </Heading>
      {/* Date de la séance, lisible par les machines. */}
      <p className="text-sm text-encre-douce">
        Séance du <time dateTime={communique.sessionDate}>{formatDay(communique.sessionDate)}</time>
      </p>
      {/* Pièce jointe : type et poids annoncés avant de télécharger. */}
      {communique.file ? (
        <p>
          <a href={`${apiUrl}${communique.file.downloadPath}`} className={linkClass}>
            Télécharger <span className="sr-only">« {communique.title} »</span> (
            {fileKind(communique.file.mimeType)}, {formatSize(communique.file.sizeBytes)})
          </a>
        </p>
      ) : null}
    </article>
  );
}
