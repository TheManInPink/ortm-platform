'use client';
// Lecteur chargé au clic, pour les listes (journaux, épisodes). Une page de douze journaux ne
// charge donc pas douze lecteurs YouTube : on montre l'image et un bouton, et le lecteur
// n'arrive qu'après le clic. Il ne démarre pas pour autant : la personne appuie ensuite sur
// lecture dans le lecteur, comme partout sur le site.
// Le lecteur est préparé par la page serveur et passé en « children » : il n'entre dans la page
// (et ne télécharge rien) qu'après le clic.

// Outils React.
import { useEffect, useRef, useState, type ReactNode } from 'react';

// Propriétés.
export interface DeferredPlayerProps {
  // Texte du bouton, par exemple « Regarder le Journal de 20H ».
  label: string;
  // Image montrée avant le clic.
  poster?: { url: string; altText: string } | null;
  // Lecteur à afficher après le clic.
  children: ReactNode;
}

// Composant.
export function DeferredPlayer({ label, poster, children }: DeferredPlayerProps) {
  // Lecteur affiché ?
  const [open, setOpen] = useState(false);
  // Zone du lecteur, pour y placer le focus après le clic.
  const zone = useRef<HTMLDivElement>(null);

  // Après le clic, le focus passe sur le lecteur : au clavier, on peut lancer la lecture tout
  // de suite, sans chercher où il est apparu.
  useEffect(() => {
    if (open) zone.current?.querySelector<HTMLElement>('iframe, audio, video')?.focus();
  }, [open]);

  // Lecteur demandé.
  if (open)
    return (
      <div ref={zone} className="w-full">
        {children}
      </div>
    );
  // Avant le clic : image et bouton.
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="group relative block w-full overflow-hidden rounded bg-encre text-left"
    >
      {poster ? (
        // Image servie par l'API : son adresse n'est connue qu'au rendu.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={poster.url}
          alt=""
          width={640}
          height={360}
          loading="lazy"
          className="aspect-video w-full object-cover opacity-80 group-hover:opacity-100"
        />
      ) : (
        // Sans image, un fond sombre au même format.
        <span aria-hidden="true" className="block aspect-video w-full" />
      )}
      {/* Bouton de lecture dessiné au centre, et texte du bouton en bas. */}
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3">
        <span
          aria-hidden="true"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-rouge-700 text-2xl text-papier"
        >
          ▶
        </span>
        <span className="rounded bg-encre/80 px-2 py-1 text-center font-semibold text-papier">
          {label}
        </span>
      </span>
    </button>
  );
}
