// Carte d'un document de la Direction : type, dates, poids du fichier et lien de téléchargement.
// Un appel d'offres montre aussi sa date limite et dit s'il est encore ouvert.

// Type du document, généré depuis la requête GraphQL.
import type { DocumentCardFragment } from '@ortm/api-client';
// Rubriques et dates.
import { formatDeadline, formatPublished, isOpen, sectionByType } from '../lib/direction';
// Type et poids du fichier.
import { fileKind, formatSize } from '../lib/format';
// Style des liens.
import { linkClass } from './styles';

// Propriétés.
export interface DocumentCardProps {
  // Document.
  document: DocumentCardFragment;
  // Adresse publique de l'API, où se trouvent les fichiers.
  apiUrl: string;
  // Moment du rendu, pour dire si un appel d'offres est encore ouvert.
  now: Date;
  // Niveau du titre, selon l'endroit de la page.
  headingLevel?: 'h2' | 'h3';
}

// Composant serveur.
export function DocumentCard({ document, apiUrl, now, headingLevel = 'h3' }: DocumentCardProps) {
  // Balise du titre.
  const Heading = headingLevel;
  // Nom du type (« Appel d'offres »...).
  const label = sectionByType(document.type)?.label ?? 'Document';
  // Ouvert, clos, ou rien quand il n'y a pas de date limite.
  const open = isOpen(document.deadlineAt, now);
  return (
    <article className="flex h-full flex-col gap-3 rounded border border-encre-douce/20 bg-papier p-4">
      {/* Type du document et état de l'appel d'offres. La couleur n'est jamais seule : le mot
          « Ouvert » ou « Clos » est écrit. */}
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className="text-vert-700 uppercase">{label}</span>
        {open === null ? null : (
          <span
            className={
              open
                ? 'rounded bg-vert-50 px-2 py-0.5 text-vert-900'
                : 'rounded bg-rouge-50 px-2 py-0.5 text-rouge-900'
            }
          >
            {open ? 'Ouvert' : 'Clos'}
          </span>
        )}
      </p>
      <Heading className="text-lg font-bold text-encre">{document.title}</Heading>
      {/* Dates, année et région, lisibles par les machines quand ce sont des dates. */}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {document.publishedAt ? (
          <>
            <dt className="text-encre-douce">Publié le</dt>
            <dd>
              <time dateTime={document.publishedAt}>{formatPublished(document.publishedAt)}</time>
            </dd>
          </>
        ) : null}
        {document.deadlineAt ? (
          <>
            <dt className="text-encre-douce">Date limite</dt>
            <dd className="font-semibold">
              <time dateTime={document.deadlineAt}>{formatDeadline(document.deadlineAt)}</time>
            </dd>
          </>
        ) : null}
        {document.year ? (
          <>
            <dt className="text-encre-douce">Année</dt>
            <dd>{document.year}</dd>
          </>
        ) : null}
        {document.region ? (
          <>
            <dt className="text-encre-douce">Région</dt>
            <dd>{document.region.name}</dd>
          </>
        ) : null}
      </dl>
      {/* Présentation, ou biographie rédigée : les retours à la ligne sont gardés. */}
      {document.description ? (
        <p className="whitespace-pre-line text-encre">{document.description}</p>
      ) : null}
      {/* Fichier : type et poids annoncés avant de télécharger. Le lien reste en bas de la
          carte, au même endroit pour toutes. */}
      {document.file ? (
        <p className="mt-auto pt-2">
          <a href={`${apiUrl}${document.file.downloadPath}`} className={linkClass}>
            Télécharger <span className="sr-only">« {document.title} »</span> (
            {fileKind(document.file.mimeType)}, {formatSize(document.file.sizeBytes)})
          </a>
        </p>
      ) : null}
    </article>
  );
}

// Grille de cartes, une à trois colonnes selon la largeur de l'écran.
export function DocumentGrid({
  documents,
  apiUrl,
  now,
  headingLevel,
}: {
  documents: readonly DocumentCardFragment[];
  apiUrl: string;
  now: Date;
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {documents.map((document) => (
        <li key={document.id}>
          <DocumentCard document={document} apiUrl={apiUrl} now={now} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}
