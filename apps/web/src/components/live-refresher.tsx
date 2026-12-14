'use client';
// Relit la page d'un direct de temps en temps, tant que son statut peut encore changer. Une
// personne qui attend le début voit donc le lecteur apparaître, et à la fin la page devient
// celle du replay, sans recharger elle-même.
// La relecture passe par le cache du site : l'API le vide dès qu'un direct change de statut.
// On ne relit pas quand l'onglet est caché, pour ne rien demander pour rien.

// Navigation de Next.js.
import { useRouter } from 'next/navigation';
// Outils React.
import { useEffect } from 'react';

// Propriétés.
export interface LiveRefresherProps {
  // Faux : rien à faire (replay déjà disponible).
  active: boolean;
  // Délai entre deux relectures, en millisecondes (30 secondes par défaut).
  intervalMs?: number;
}

// Composant sans affichage.
export function LiveRefresher({ active, intervalMs = 30_000 }: LiveRefresherProps) {
  // Navigation.
  const router = useRouter();

  useEffect(() => {
    // Statut définitif : pas de minuterie.
    if (!active) return;
    // Relecture si l'onglet est visible.
    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const timer = window.setInterval(tick, intervalMs);
    // Retour sur l'onglet : on relit tout de suite, le statut a pu changer entre-temps.
    const onVisible = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    // Nettoyage en quittant la page.
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active, intervalMs, router]);

  // Rien à afficher.
  return null;
}
