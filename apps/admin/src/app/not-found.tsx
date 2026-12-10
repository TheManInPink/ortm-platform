// Page affichée pour une adresse inconnue, ou un article invisible pour ce compte (l'API répond
// alors 404, sans dire si l'article existe).

// Lien interne de Next.js.
import Link from 'next/link';
// Style des liens.
import { linkClass } from '../components/styles';

// Page introuvable.
export default function NotFound() {
  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">Page introuvable</h1>
      <p className="mt-4">Cette page n’existe pas, ou vous n’avez pas le droit de la voir.</p>
      <p className="mt-4">
        <Link href="/" className={linkClass}>
          Retour au tableau de bord
        </Link>
      </p>
    </main>
  );
}
