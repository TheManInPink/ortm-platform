'use client';

// Horloge de l'en-tête : date et heure de l'appareil du visiteur, avec le nom de son fuseau.
// Elle n'est calculée que dans le navigateur. Le serveur ne connaît ni l'heure du visiteur ni
// son fuseau, et une page en cache (ISR) afficherait sinon l'heure de sa construction.

// Abonnement à une source extérieure (ici, le temps qui passe), compatible avec l'hydratation.
import { useSyncExternalStore } from 'react';

// Prévient React chaque seconde. React ne redessine que si la minute affichée a changé.
function subscribe(onChange: () => void): () => void {
  const timer = setInterval(onChange, 1000);
  return () => clearInterval(timer);
}

// Minute en cours (nombre de minutes depuis 1970) : la valeur ne change qu'une fois par minute.
function currentMinute(): number {
  return Math.floor(Date.now() / 60_000);
}

// Sur le serveur, et pendant l'hydratation, il n'y a pas encore d'heure à afficher.
function noMinute(): null {
  return null;
}

// Date longue, en français, dans le fuseau de l'appareil.
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full' });
// Heure et minutes.
const timeFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

// Composant affiché dans la barre du haut.
export function LiveClock() {
  // Minute en cours côté navigateur, null côté serveur.
  const minute = useSyncExternalStore(subscribe, currentMinute, noMinute);
  // Avant l'hydratation : une ligne vide de même hauteur, pour que rien ne bouge ensuite.
  if (minute === null) return <p className="min-h-6" aria-hidden="true" />;
  // Instant affiché.
  const now = new Date(minute * 60_000);
  // Fuseau horaire de l'appareil, par exemple « Africa/Bamako ».
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <p className="min-h-6 text-sm" data-testid="horloge">
      {/* Date et heure lisibles par les machines (attribut dateTime) et par les personnes. */}
      <time dateTime={now.toISOString()}>
        <span className="capitalize">{dateFormat.format(now)}</span>, {timeFormat.format(now)}
      </time>{' '}
      <span className="text-encre-douce">(fuseau {timeZone})</span>
    </p>
  );
}
