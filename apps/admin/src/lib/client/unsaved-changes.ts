// Alerte avant de quitter une page avec des modifications non enregistrées.

// Effet React.
import { useEffect } from 'react';

// Question posée avant de suivre un lien du back-office.
export const LEAVE_MESSAGE =
  'Vous avez des modifications non enregistrées. Voulez-vous vraiment quitter cette page ?';

// Tant que « active » est vrai, on prévient avant de quitter la page.
export function useUnsavedChangesWarning(active: boolean): void {
  // L'effet se branche et se débranche quand « active » change.
  useEffect(() => {
    // Rien à surveiller.
    if (!active) return;
    // Fermeture de l'onglet, rechargement, ou lien vers un autre site : le navigateur affiche
    // sa propre question (le texte ne peut pas être choisi).
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    // Lien interne : Next.js change de page sans recharger, donc beforeunload ne se déclenche
    // pas. On intercepte le clic avant lui (phase de capture sur window).
    const onClick = (event: MouseEvent) => {
      // Clic déjà annulé, clic droit, ou ouverture dans un nouvel onglet : on laisse faire.
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // Lien cliqué (le clic peut viser un élément à l'intérieur du lien).
      const target = event.target instanceof Element ? event.target : null;
      const link = target?.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      // Nouvel onglet ou téléchargement : la page reste ouverte.
      if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      // Lien vers un autre site : beforeunload s'en occupe.
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Ancre dans la même page : rien n'est perdu.
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;
      // On demande confirmation ; en cas de refus, le clic n'atteint jamais Next.js.
      if (!window.confirm(LEAVE_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    // Branchement.
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('click', onClick, true);
    // Débranchement.
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('click', onClick, true);
    };
  }, [active]);
}
