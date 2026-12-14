// Page d'un communiqué du Conseil des ministres : titre, date de la séance, texte et pièce
// jointe. Un communiqué peut n'avoir qu'un texte, sans fichier : il lui faut donc sa page.
// Rendu ISR, rafraîchi par l'API (étiquette « communiques ») à chaque enregistrement.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne et page 404.
import Link from 'next/link';
import { notFound } from 'next/navigation';
// Composants.
import { container, linkClass, pageTitle } from '../../../components/styles';
// Adresse publique de l'API (pièce jointe).
import { publicApiUrl } from '../../../lib/api';
// Données.
import { getCommunique } from '../../../lib/data';
// Mises en forme.
import { fileKind, formatDay, formatSize } from '../../../lib/format';
// Métadonnées d'une page absente.
import { NOT_FOUND_METADATA } from '../../../lib/seo';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Aucune page construite pendant le build : chacune l'est à sa première visite.
export function generateStaticParams(): { slug: string }[] {
  return [];
}

// Propriétés reçues de Next.js.
interface CommuniquePageProps {
  params: Promise<{ slug: string }>;
}

// Titre, description et adresse canonique.
export async function generateMetadata({ params }: CommuniquePageProps): Promise<Metadata> {
  const communique = await getCommunique((await params).slug);
  if (!communique) return NOT_FOUND_METADATA;
  return {
    title: communique.title,
    description: `Communiqué du Conseil des ministres, séance du ${formatDay(communique.sessionDate)}.`,
    alternates: { canonical: `/communiques/${communique.slug}` },
  };
}

// Composant serveur.
export default async function CommuniquePage({ params }: CommuniquePageProps) {
  // Communiqué publié, sinon page 404.
  const communique = await getCommunique((await params).slug);
  if (!communique) notFound();
  return (
    <div className={`${container} py-8`}>
      {/* Retour à la liste. */}
      <nav aria-label="Fil d’Ariane" className="mb-6">
        <Link href="/communiques" className={linkClass}>
          Tous les communiqués
        </Link>
      </nav>
      <article className="max-w-3xl space-y-6">
        <header className="space-y-2">
          <h1 className={pageTitle}>{communique.title}</h1>
          <p className="text-encre-douce">
            Séance du{' '}
            <time dateTime={communique.sessionDate}>{formatDay(communique.sessionDate)}</time>
          </p>
        </header>
        {/* Pièce jointe, annoncée avec son type et son poids. */}
        {communique.file ? (
          <p>
            <a href={`${publicApiUrl()}${communique.file.downloadPath}`} className={linkClass}>
              Télécharger le communiqué ({fileKind(communique.file.mimeType)},{' '}
              {formatSize(communique.file.sizeBytes)})
            </a>
          </p>
        ) : null}
        {/* Texte. Le HTML vient du back-office et a été assaini par l'API à l'enregistrement. */}
        {communique.body ? (
          <div className="corps-article" dangerouslySetInnerHTML={{ __html: communique.body }} />
        ) : null}
      </article>
    </div>
  );
}
