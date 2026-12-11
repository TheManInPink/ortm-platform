'use client';

// Confirmation ou désinscription depuis le lien reçu par courriel.
// Le jeton est après le « # » de l'adresse : le navigateur ne l'envoie jamais au serveur, il
// n'apparaît donc dans aucun journal. On attend un clic avant d'appeler l'API, parce que
// certains antivirus de messagerie ouvrent les liens tout seuls pour les inspecter.

// Abonnement au fragment de l'adresse, état d'envoi.
import { useState, useSyncExternalStore, useTransition } from 'react';
// Lien interne de Next.js.
import Link from 'next/link';
// Actions serveur.
import { confirmSubscription, unsubscribe } from '../lib/newsletter';
// Forme du résultat.
import type { NewsletterState } from '../lib/newsletter-state';
// Styles.
import { linkClass, primaryButton } from './styles';

// Prévient React quand le fragment change (lien collé dans la même page).
function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

// Jeton lu dans « #token=... », ou chaîne vide.
function readToken(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
}

// Sur le serveur, il n'y a pas de fragment.
function noToken(): null {
  return null;
}

// Textes propres à chaque action.
const TEXTS = {
  confirmer: {
    intro: 'Cliquez sur le bouton pour confirmer votre inscription à la lettre d’information.',
    button: 'Confirmer mon inscription',
    action: confirmSubscription,
  },
  desinscrire: {
    intro: 'Cliquez sur le bouton pour ne plus recevoir la lettre d’information.',
    button: 'Me désinscrire',
    action: unsubscribe,
  },
};

// Composant client.
export function NewsletterToken({ mode }: { mode: keyof typeof TEXTS }) {
  // Jeton du lien (null avant l'hydratation).
  const token = useSyncExternalStore(subscribe, readToken, noToken);
  // Résultat de l'appel.
  const [result, setResult] = useState<NewsletterState | null>(null);
  // Envoi en cours.
  const [pending, startTransition] = useTransition();
  // Textes de cette page.
  const texts = TEXTS[mode];
  // Pendant l'hydratation : rien à montrer encore.
  if (token === null) return null;
  // Lien sans jeton.
  if (!token)
    return (
      <p>
        Ce lien est incomplet. Ouvrez le lien reçu par courriel, ou copiez-le en entier dans la
        barre d’adresse.
      </p>
    );
  return (
    <div className="space-y-4">
      {/* Action pas encore faite, ou échec qu'on peut retenter. */}
      {result?.status !== 'success' ? (
        <>
          <p>{texts.intro}</p>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setResult(await texts.action(token));
              })
            }
            className={primaryButton}
          >
            {pending ? 'Envoi en cours…' : texts.button}
          </button>
        </>
      ) : null}
      {/* Résultat, lu automatiquement par les lecteurs d'écran. */}
      <p
        role="status"
        className={
          result?.status === 'error'
            ? 'font-semibold text-rouge-700'
            : result?.status === 'success'
              ? 'font-semibold text-vert-900'
              : 'sr-only'
        }
      >
        {result?.message}
      </p>
      {result?.status === 'success' ? (
        <p>
          <Link href="/" className={linkClass}>
            Retour à l’accueil
          </Link>
        </p>
      ) : null}
    </div>
  );
}
