'use client';

// Formulaire d'inscription à la lettre d'information, dans le pied de page.
// Il passe par une action serveur : sans JavaScript, le formulaire est envoyé normalement et la
// page revient avec le message ; avec JavaScript, seul le message change.

// État renvoyé par l'action et état d'envoi.
import { useActionState } from 'react';
// Action serveur.
import { subscribeToNewsletter } from '../lib/newsletter';
// État de départ.
import { initialNewsletterState } from '../lib/newsletter-state';
// Styles.
import { inputClass, primaryButton } from './styles';

// Composant client.
export function NewsletterForm() {
  // Message du dernier envoi, action à brancher sur le formulaire, envoi en cours.
  const [state, action, pending] = useActionState(subscribeToNewsletter, initialNewsletterState);
  // Champ marqué invalide après un refus.
  const emailInvalid = state.field === 'email';
  const consentInvalid = state.field === 'consent';
  return (
    <form action={action} className="space-y-3" noValidate>
      {/* Adresse électronique. L'autocomplétion aide les personnes qui tapent difficilement. */}
      <div>
        <label htmlFor="newsletter-email" className="block font-semibold">
          Adresse électronique
        </label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          // Saisie gardée après une erreur.
          defaultValue={state.values?.email}
          aria-invalid={emailInvalid || undefined}
          aria-describedby={emailInvalid ? 'newsletter-message' : undefined}
          className={inputClass}
        />
      </div>
      {/* Consentement explicite, exigé par l'API. */}
      <div className="flex items-start gap-2">
        <input
          id="newsletter-consent"
          name="consent"
          type="checkbox"
          value="oui"
          required
          defaultChecked={state.values?.consent}
          aria-invalid={consentInvalid || undefined}
          aria-describedby={consentInvalid ? 'newsletter-message' : undefined}
          className="mt-1 size-5 shrink-0 accent-vert-700"
        />
        <label htmlFor="newsletter-consent">
          J’accepte de recevoir la lettre d’information de l’ORTM. Je pourrai me désinscrire à tout
          moment.
        </label>
      </div>
      {/* Piège à robots : caché aux personnes et aux lecteurs d'écran, hors tabulation. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="newsletter-website">Ne pas remplir</label>
        <input
          id="newsletter-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      {/* Envoi, désactivé pendant la demande pour éviter les doubles clics. */}
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? 'Envoi en cours…' : 'S’inscrire'}
      </button>
      {/* Zone lue automatiquement par les lecteurs d'écran quand le message change. */}
      <p
        id="newsletter-message"
        role="status"
        className={
          state.status === 'error'
            ? 'font-semibold text-rouge-700'
            : state.status === 'success'
              ? 'font-semibold text-vert-900'
              : 'sr-only'
        }
      >
        {state.message}
      </p>
    </form>
  );
}
