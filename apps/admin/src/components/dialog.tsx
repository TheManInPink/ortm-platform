'use client';
// Fenêtre de dialogue modale accessible : titre annoncé, focus placé dans la fenêtre, touche
// Échap pour fermer, et Tab qui reste dans la fenêtre tant qu'elle est ouverte.

// Outils React.
import { useEffect, useId, useRef, type ReactNode } from 'react';

// Propriétés de la fenêtre.
interface DialogProps {
  // Titre lu par les lecteurs d'écran.
  title: string;
  // Fenêtre affichée ou non.
  open: boolean;
  // Fermeture demandée (Échap ou bouton Annuler).
  onClose: () => void;
  // « alertdialog » pour une confirmation importante (action destructive, conflit).
  role?: 'dialog' | 'alertdialog';
  // Contenu.
  children: ReactNode;
}

// Éléments qui peuvent recevoir le focus.
const FOCUSABLE = 'textarea, input, select, button, a[href], [tabindex]:not([tabindex="-1"])';

// Fenêtre modale.
export function Dialog({ title, open, onClose, role = 'dialog', children }: DialogProps) {
  // Fenêtre dans le DOM.
  const panel = useRef<HTMLDivElement>(null);
  // Identifiant du titre.
  const titleId = useId();
  // Dernière fonction de fermeture, sans relancer l'effet à chaque rendu (sinon le focus
  // sauterait au premier champ à chaque frappe).
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // À l'ouverture : focus dans la fenêtre, clavier surveillé. À la fermeture : retour du focus.
  useEffect(() => {
    // Rien à faire tant que la fenêtre est fermée.
    if (!open) return;
    // Élément qui avait le focus (le bouton qui a ouvert la fenêtre).
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Premier champ ou bouton de la fenêtre.
    panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    // Touches du clavier.
    const onKeyDown = (event: KeyboardEvent) => {
      // Échap ferme la fenêtre.
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      // Tab tourne en boucle dans la fenêtre.
      if (event.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => !item.hasAttribute('disabled'),
      );
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    // Nettoyage à la fermeture.
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previous?.focus();
    };
  }, [open]);

  // Fenêtre fermée : rien n'est affiché.
  if (!open) return null;
  // Voile sombre et fenêtre centrée.
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-encre/60 p-4">
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded bg-papier p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-xl font-bold text-encre">
          {title}
        </h2>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
