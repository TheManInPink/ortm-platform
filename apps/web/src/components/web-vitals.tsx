'use client';
// Mesure la vitesse réelle du site chez les visiteurs (Web Vitals) : affichage du contenu
// principal (LCP), réponse aux clics (INP), décalage visuel (CLS), premier affichage (FCP) et
// première réponse du serveur (TTFB). Rien n'est affiché, aucun cookie n'est posé.

// Mesures fournies par Next.js.
import { useReportWebVitals } from 'next/web-vitals';
// Effet React.
import { useEffect } from 'react';
// Noms des mesures et types de pages, partagés avec l'API.
import { sitePageKind, WEB_VITAL_NAMES, type WebVitals as Batch } from '@ortm/domain';
// Envoi qui survit à la fermeture de la page.
import { sendJson } from '@ortm/observability/browser';

// Nom d'une mesure acceptée par l'API.
type Name = Batch['metrics'][number]['name'];
// Mesures en attente d'envoi (la dernière valeur de chacune).
const pending = new Map<Name, number>();
// Type de la page ouverte en premier : c'est elle que les mesures décrivent.
let page: Batch['page'] = 'autre';

// Garde une mesure. La fonction est déclarée ici, hors du composant, pour ne jamais changer :
// sinon Next.js redonnerait toutes les mesures à chaque rendu.
function keep(metric: { name: string; value: number }): void {
  // Next.js donne aussi ses propres mesures : on ne prend que les Web Vitals.
  if ((WEB_VITAL_NAMES as readonly string[]).includes(metric.name))
    pending.set(metric.name as Name, metric.value);
}

// Envoie les mesures en attente, en un seul lot.
function flush(): void {
  if (pending.size === 0) return;
  // Trois décimales suffisent, même pour CLS.
  const metrics = [...pending].map(([name, value]) => ({
    name,
    value: Math.round(value * 1000) / 1000,
  }));
  pending.clear();
  sendJson('/api/web-vitals', { page, metrics } satisfies Batch);
}

// Composant placé une fois dans la mise en page.
export function WebVitals() {
  // Écoute des mesures.
  useReportWebVitals(keep);
  useEffect(() => {
    page = sitePageKind(location.pathname);
    // LCP, CLS et INP ne sont définitifs que lorsque la page passe à l'arrière-plan ou se ferme.
    // C'est aussi le dernier moment où un envoi est sûr de partir, surtout sur mobile.
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    addEventListener('visibilitychange', onHidden);
    addEventListener('pagehide', flush);
    // Nettoyage.
    return () => {
      removeEventListener('visibilitychange', onHidden);
      removeEventListener('pagehide', flush);
    };
  }, []);
  // Rien à afficher.
  return null;
}
