// Dit si React a pris la main sur la page (hydratation terminée).
// Avant ce moment, la page vient du serveur mais aucun gestionnaire d'événement n'est branché :
// un clic sur « Envoyer » déclencherait l'envoi classique du navigateur, sans validation, et
// un formulaire sans méthode mettrait les champs dans l'adresse (mots de passe compris).
// Les formulaires gardent donc leur bouton désactivé jusque-là.

// Abonnement à une source extérieure à React.
import { useSyncExternalStore } from 'react';

// Rien à écouter : la valeur ne change plus une fois la page hydratée.
function subscribe(): () => void {
  // Fonction de désabonnement vide.
  return () => undefined;
}

// Vrai dans le navigateur une fois React branché, faux pendant le rendu serveur et
// l'hydratation (React utilise alors la valeur « serveur »).
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
