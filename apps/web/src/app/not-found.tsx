// Page 404 : adresse inconnue, ou contenu retiré du site.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Styles.
import { container, linkClass, pageTitle } from '../components/styles';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'Page introuvable' };

// Composant serveur, affiché dans la mise en page commune.
export default function NotFound() {
  return (
    <div className={`${container} space-y-4 py-12`}>
      <h1 className={pageTitle}>Page introuvable</h1>
      <p className="max-w-prose text-lg">
        Cette page n’existe pas ou n’est plus en ligne. Le contenu a peut-être été déplacé.
      </p>
      <ul className="space-y-2">
        <li>
          <Link href="/" className={linkClass}>
            Revenir à l’accueil
          </Link>
        </li>
        <li>
          <Link href="/articles" className={linkClass}>
            Chercher un article
          </Link>
        </li>
      </ul>
    </div>
  );
}
