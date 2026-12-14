// En-tête commun : horloge, logo (réglé dans le back-office) et navigation principale.

// Lien interne de Next.js.
import Link from 'next/link';
// Horloge calculée dans le navigateur.
import { LiveClock } from './live-clock';
// Largeur commune.
import { container } from './styles';

// Liens de la navigation principale.
export const NAV_LINKS = [
  { href: '/', label: 'Accueil' },
  { href: '/articles', label: 'Articles' },
  { href: '/journaux', label: 'Journaux' },
  { href: '/emissions', label: 'Émissions' },
  { href: '/directs', label: 'Directs' },
  { href: '/radios', label: 'Radios' },
  { href: '/sport', label: 'Sport' },
  { href: '/categories', label: 'Rubriques' },
  { href: '/regions', label: 'Régions' },
  { href: '/communiques', label: 'Communiqués' },
  { href: '/direction', label: 'Direction' },
];

// Données de l'en-tête.
export interface SiteHeaderProps {
  // Adresse du logo choisi dans le back-office (/settings), ou null.
  logoUrl: string | null;
  // Nom officiel du site.
  siteName: string;
}

// Composant serveur : le logo et les liens font partie de la page en cache.
export function SiteHeader({ logoUrl, siteName }: SiteHeaderProps) {
  return (
    <header className="bg-papier">
      {/* Bande aux trois couleurs du logo, purement décorative. */}
      <div aria-hidden="true" className="flex h-1.5">
        <span className="flex-1 bg-vert-500" />
        <span className="flex-1 bg-jaune-400" />
        <span className="flex-1 bg-rouge-600" />
      </div>
      {/* Barre du haut : l'horloge. */}
      <div className="border-b border-encre-douce/20 bg-fond">
        <div className={`${container} py-1`}>
          <LiveClock />
        </div>
      </div>
      <div className={`${container} flex flex-wrap items-center justify-between gap-4 py-3`}>
        {/* Logo, qui ramène à l'accueil. Son texte alternatif dit où mène le lien. */}
        <Link href="/" className="flex items-center gap-3">
          {logoUrl ? (
            // Image servie par l'API (logo modifiable) : le composant Image de Next.js
            // demanderait de connaître son adresse au moment du build.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt={`${siteName}, retour à l’accueil`}
              width={160}
              height={56}
              className="h-14 w-auto"
            />
          ) : (
            // Sans logo réglé, le sigle en texte.
            <span className="text-3xl font-black text-vert-700 italic">
              ORTM<span className="sr-only">, retour à l’accueil</span>
            </span>
          )}
        </Link>
        {/* Navigation principale : les liens passent à la ligne sur un petit écran. */}
        <nav aria-label="Navigation principale">
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-block py-2 font-semibold text-vert-700 hover:text-vert-900 hover:underline"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
