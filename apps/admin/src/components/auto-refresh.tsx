'use client';
// Relit la page serveur à intervalle régulier (liste de la régie) : les statuts changés par
// YouTube ou par un collègue apparaissent sans recharger. Rien n'est demandé quand l'onglet est
// caché, et la page est relue dès qu'il redevient visible.

// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useEffect } from 'react';

// Propriétés.
interface AutoRefreshProps {
  // Intervalle entre deux relectures, en millisecondes.
  intervalMs: number;
}

// Composant sans affichage.
export function AutoRefresh({ intervalMs }: AutoRefreshProps) {
  // Routeur de Next.js.
  const router = useRouter();
  useEffect(() => {
    // Relit la page si l'onglet est visible.
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    // Relecture régulière.
    const timer = window.setInterval(refresh, intervalMs);
    // Retour sur l'onglet : relecture immédiate.
    document.addEventListener('visibilitychange', refresh);
    // Nettoyage quand on quitte la page.
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, intervalMs]);
  // Rien à afficher.
  return null;
}
