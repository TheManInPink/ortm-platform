'use client';

// Bandeau « À LA UNE » : les titres prioritaires défilent de droite à gauche.
// Accessibilité (WCAG 2.2.2, « Mettre en pause, arrêter, masquer ») :
// - un bouton met le défilement en pause et le relance ;
// - le survol à la souris et le focus clavier arrêtent aussi le défilement, pour qu'on puisse
//   lire un titre et cliquer dessus ;
// - quand le système demande moins d'animations (prefers-reduced-motion), rien ne bouge et
//   les titres se lisent en faisant défiler la bande à la main.

// État local du bouton.
import { useState } from 'react';
// Lien interne de Next.js.
import Link from 'next/link';
// Style du bouton.
import { secondaryButton } from './styles';

// Titre affiché dans le bandeau.
export interface TickerItem {
  // Identifiant d'URL de l'article.
  slug: string;
  // Titre.
  title: string;
}

// Secondes de défilement par titre : la vitesse reste lisible quel que soit leur nombre.
const SECONDS_PER_ITEM = 7;

// Liste des titres. La seconde copie sert seulement à boucler sans trou : elle est cachée aux
// lecteurs d'écran et sortie de l'ordre de tabulation.
function Items({ items, copy }: { items: TickerItem[]; copy?: boolean }) {
  return (
    <ul
      aria-hidden={copy ? true : undefined}
      className={`flex shrink-0 gap-10 pr-10 ${copy ? 'motion-reduce:hidden' : ''}`}
    >
      {items.map((item) => (
        <li key={item.slug} className="shrink-0">
          <Link
            href={`/articles/${item.slug}`}
            tabIndex={copy ? -1 : undefined}
            className="font-semibold whitespace-nowrap text-encre hover:text-vert-700 hover:underline"
          >
            {item.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Composant placé sous l'en-tête.
export function Ticker({ items }: { items: TickerItem[] }) {
  // Défilement arrêté par le bouton.
  const [paused, setPaused] = useState(false);
  // Rien à faire défiler : pas de bandeau.
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="a-la-une" className="border-y border-encre-douce/20 bg-papier">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:flex-nowrap">
        {/* Titre du bandeau, lu en premier par les lecteurs d'écran. */}
        <h2
          id="a-la-une"
          className="shrink-0 rounded bg-rouge-700 px-2 py-1 text-sm font-black tracking-wide text-papier"
        >
          À LA UNE
        </h2>
        {/* Bouton placé avant les titres : on l'atteint avant d'entrer dans le défilement.
            Inutile quand rien ne bouge (préférence « moins d'animations »). */}
        <button
          type="button"
          onClick={() => setPaused((value) => !value)}
          className={`${secondaryButton} min-h-9 shrink-0 px-3 py-1 text-sm motion-reduce:hidden`}
        >
          {/* Icône décorative : le texte du bouton suffit. */}
          <span aria-hidden="true" className="mr-1">
            {paused ? '▶' : '❚❚'}
          </span>
          {paused ? 'Reprendre le défilement' : 'Mettre en pause'}
        </button>
        {/* Fenêtre du bandeau. Quand le défilement est arrêté (focus clavier, préférence
            système), on peut la faire glisser à la main : le navigateur y amène aussi le titre
            qui reçoit le focus. */}
        <div className="w-full min-w-0 overflow-x-auto [scrollbar-width:thin] sm:flex-1">
          <div
            data-testid="bande-defilante"
            data-paused={paused}
            className={`flex w-max animate-defilement hover:[animation-play-state:paused] focus-within:animate-none motion-reduce:animate-none ${paused ? '[animation-play-state:paused]' : ''}`}
            style={{ animationDuration: `${items.length * SECONDS_PER_ITEM}s` }}
          >
            <Items items={items} />
            <Items items={items} copy />
          </div>
        </div>
      </div>
    </section>
  );
}
