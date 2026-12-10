'use client';
// Bouton de déconnexion : le BFF ferme la session dans l'API et efface les cookies.

// État local.
import { useState } from 'react';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Changement de page avec rechargement.
import { navigateTo } from '../lib/client/navigate';
// Style des boutons.
import { secondaryButton } from './styles';

// Bouton.
export function LogoutButton() {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Envoi en cours : le bouton est désactivé.
  const [busy, setBusy] = useState(false);

  // Clic.
  const logout = async () => {
    setBusy(true);
    try {
      // Fermeture de la session.
      await bff('/bff/auth/logout', { method: 'POST' });
    } catch {
      // Même en cas d'échec, on quitte l'espace de travail : la page de connexion dira si
      // la session est encore ouverte.
    }
    // On recharge complètement la page de connexion : plus rien de l'ancienne session ne
    // reste en mémoire dans l'onglet.
    navigateTo('/connexion');
  };

  return (
    <button type="button" onClick={logout} disabled={!hydrated || busy} className={secondaryButton}>
      {busy ? 'Déconnexion…' : 'Se déconnecter'}
    </button>
  );
}
