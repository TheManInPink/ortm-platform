// Bloc « Communiqué du Conseil des ministres », présent sur toutes les pages : la photo réglée
// dans le back-office, le dernier communiqué et les filtres jour, mois et année.

// Lien interne de Next.js.
import Link from 'next/link';
// Type du communiqué.
import type { CommuniqueCardFragment } from '@ortm/api-client';
// Filtres et affichage d'un communiqué.
import { CommuniqueFilters } from './communique-filters';
import { CommuniqueItem } from './communique-item';
// Styles.
import { container, linkClass, sectionTitle } from './styles';

// Propriétés.
export interface CommuniqueBlockProps {
  // Dernier communiqué publié, s'il y en a un.
  latest: CommuniqueCardFragment | null;
  // Photo du Conseil des ministres (réglages), ou null.
  photoUrl: string | null;
  // Années qui ont des communiqués.
  years: number[];
  // Adresse publique de l'API (pièces jointes).
  apiUrl: string;
}

// Composant serveur.
export function CommuniqueBlock({ latest, photoUrl, years, apiUrl }: CommuniqueBlockProps) {
  return (
    <aside aria-labelledby="communique-titre" className="border-t-4 border-jaune-400 bg-jaune-50">
      <div className={`${container} grid gap-6 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
        {/* Photo de la séance, quand elle est réglée. */}
        {photoUrl ? (
          // Image servie par l'API, modifiable dans le back-office.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt="Séance du Conseil des ministres"
            width={480}
            height={320}
            loading="lazy"
            className="h-auto w-full rounded object-cover"
          />
        ) : null}
        <div className={`space-y-4 ${photoUrl ? '' : 'md:col-span-2'}`}>
          <h2 id="communique-titre" className={sectionTitle}>
            Communiqué du Conseil des ministres
          </h2>
          {/* Dernier communiqué, ou un message s'il n'y en a pas encore. */}
          {latest ? (
            <CommuniqueItem communique={latest} apiUrl={apiUrl} />
          ) : (
            <p>Aucun communiqué n’est publié pour le moment.</p>
          )}
          {/* Recherche d'un communiqué plus ancien. */}
          <div className="space-y-2">
            <h3 className="font-bold text-encre">Retrouver un communiqué</h3>
            <CommuniqueFilters years={years} idPrefix="bloc-communique" />
          </div>
          <p>
            <Link href="/communiques" className={linkClass}>
              Tous les communiqués
            </Link>
          </p>
        </div>
      </div>
    </aside>
  );
}
