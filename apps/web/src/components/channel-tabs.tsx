// Onglets des chaînes de la page des émissions : « Tout », puis chaque chaîne (ORTM 1, ORTM 2,
// Chaîne 2, Radio Mali, Radio Rurale), dans l'ordre réglé dans le back-office.
// Ce sont de vrais liens et pas des onglets ARIA : chaque onglet a sa propre adresse, qu'on peut
// partager, et le bouton « Précédent » du navigateur fonctionne. L'onglet actif est annoncé
// avec aria-current.

// Lien interne de Next.js.
import Link from 'next/link';

// Propriétés.
export interface ChannelTabsProps {
  // Chaînes proposées.
  channels: readonly { slug: string; name: string }[];
  // Chaîne choisie, absente pour « Tout ».
  current?: string;
  // Adresse d'un onglet (undefined pour « Tout »).
  hrefFor: (channel?: string) => string;
}

// Style d'un onglet, actif ou non.
const tab = 'inline-flex min-h-11 items-center rounded-t border-b-4 px-4 font-semibold';
const active = `${tab} border-vert-700 bg-papier text-encre`;
const inactive = `${tab} border-transparent text-vert-700 hover:border-vert-500 hover:bg-papier`;

// Composant serveur.
export function ChannelTabs({ channels, current, hrefFor }: ChannelTabsProps) {
  // « Tout » d'abord, puis les chaînes.
  const items = [{ slug: undefined, name: 'Tout' }, ...channels];
  return (
    <nav aria-label="Chaînes">
      <ul className="flex flex-wrap gap-x-1 gap-y-2 border-b border-encre-douce/30">
        {items.map((item) => {
          // Onglet choisi.
          const selected = item.slug === current;
          return (
            <li key={item.slug ?? 'tout'}>
              <Link
                href={hrefFor(item.slug)}
                aria-current={selected ? 'page' : undefined}
                className={selected ? active : inactive}
              >
                {item.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
