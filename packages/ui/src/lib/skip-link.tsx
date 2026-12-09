// Lien « Aller au contenu » : invisible à la souris, il apparaît au premier appui sur Tab.
// Il évite aux personnes qui naviguent au clavier de traverser tout l'en-tête à chaque page.

// Propriétés du composant.
export interface SkipLinkProps {
  // Cible du lien : l'identifiant de la zone principale.
  href?: string;
}

// Composant placé tout en haut de chaque mise en page.
export function SkipLink({ href = '#contenu' }: SkipLinkProps) {
  // Caché visuellement (sr-only) tant qu'il n'a pas le focus.
  return (
    <a
      href={href}
      className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-papier focus:px-4 focus:py-2 focus:font-semibold focus:text-vert-700"
    >
      Aller au contenu
    </a>
  );
}
