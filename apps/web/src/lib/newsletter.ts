'use server';

// Actions serveur de la lettre d'information : inscription (pied de page), confirmation et
// désinscription (liens reçus par courriel). Le navigateur ne parle jamais à l'API : il
// envoie le formulaire au serveur Next.js, qui appelle l'API.

// En-têtes de la requête du visiteur.
import { headers } from 'next/headers';
// Client REST typé.
import { createApiClient } from '@ortm/api-client';
// Mêmes règles de validation que l'API.
import { newsletterSubscribeSchema, newsletterTokenSchema } from '@ortm/domain';
// Adresse de l'API.
import { apiUrl } from './api';
// Forme du résultat affiché.
import type { NewsletterState } from './newsletter-state';
// Adresse du visiteur transmise à l'API.
import { visitorHeaders } from './visitor';

// Message de panne, commun aux trois actions.
const UNAVAILABLE: NewsletterState = {
  status: 'error',
  message: 'Le service est momentanément indisponible. Réessayez dans quelques minutes.',
};

// Prépare un appel à l'API : client, en-têtes du visiteur et délai maximal.
async function callOptions() {
  return {
    client: createApiClient({ baseUrl: apiUrl() }),
    init: {
      headers: visitorHeaders(await headers()),
      // Jamais de cache : chaque envoi est une action.
      cache: 'no-store' as const,
      // On n'attend pas plus de 10 secondes.
      signal: AbortSignal.timeout(10_000),
    },
  };
}

// Inscription depuis le pied de page.
export async function subscribeToNewsletter(
  _previous: NewsletterState,
  formData: FormData,
): Promise<NewsletterState> {
  // Saisie de la personne. La case cochée envoie « oui ».
  const email = formData.get('email');
  const values = {
    email: typeof email === 'string' ? email.trim() : '',
    consent: formData.get('consent') === 'oui',
  };
  // Piège à robots : un humain ne voit pas ce champ et le laisse vide.
  const website = formData.get('website');
  // Envoi.
  const state = await subscribe(values, typeof website === 'string' ? website : '');
  // En cas d'erreur, la saisie revient pour être corrigée ; après une réussite, le formulaire
  // est vide.
  return state.status === 'error' ? { ...state, values } : state;
}

// Vérification de la saisie, puis appel à l'API.
async function subscribe(
  values: { email: string; consent: boolean },
  website: string,
): Promise<NewsletterState> {
  // Mêmes règles que l'API.
  const parsed = newsletterSubscribeSchema.safeParse({
    ...values,
    website: website || undefined,
  });
  // Saisie incomplète : on désigne le champ en cause.
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] === 'consent' ? 'consent' : 'email';
    return field === 'consent'
      ? { status: 'error', field, message: 'Cochez la case pour accepter de recevoir la lettre.' }
      : { status: 'error', field, message: 'Saisissez une adresse électronique valide.' };
  }
  try {
    // Appel à l'API.
    const { client, init } = await callOptions();
    const { response } = await client.POST('/api/v1/newsletter/subscribe', {
      body: parsed.data,
      ...init,
    });
    // Réponse identique que l'adresse soit connue ou non : on ne révèle rien.
    if (response.ok)
      return {
        status: 'success',
        message:
          'Merci. Si cette adresse n’est pas encore inscrite, un courriel de confirmation vient de partir. Pensez à vérifier vos indésirables.',
      };
    // Trop de demandes depuis la même adresse.
    if (response.status === 429)
      return {
        status: 'error',
        message: 'Trop de demandes en peu de temps. Réessayez dans une minute.',
      };
    // Adresse refusée par l'API.
    if (response.status === 400)
      return {
        status: 'error',
        field: 'email',
        message: 'Saisissez une adresse électronique valide.',
      };
    // Autre réponse.
    return UNAVAILABLE;
  } catch {
    // API injoignable ou trop lente.
    return UNAVAILABLE;
  }
}

// Confirmation ou désinscription : même appel, seule la route change.
async function sendToken(
  route: '/api/v1/newsletter/confirm' | '/api/v1/newsletter/unsubscribe',
  token: string,
  success: string,
): Promise<NewsletterState> {
  // Jeton mal formé : inutile d'appeler l'API.
  const parsed = newsletterTokenSchema.safeParse({ token });
  if (!parsed.success)
    return {
      status: 'error',
      message: 'Ce lien est incomplet. Copiez-le en entier depuis le courriel.',
    };
  try {
    // Appel à l'API.
    const { client, init } = await callOptions();
    const { response } = await client.POST(route, { body: parsed.data, ...init });
    // Réussite.
    if (response.ok) return { status: 'success', message: success };
    // Lien déjà utilisé ou expiré (48 heures).
    if (response.status === 400)
      return {
        status: 'error',
        message: 'Ce lien n’est plus valable. Inscrivez-vous de nouveau depuis le bas de la page.',
      };
    // Autre réponse.
    return UNAVAILABLE;
  } catch {
    // API injoignable.
    return UNAVAILABLE;
  }
}

// Confirme une inscription (lien du courriel).
export async function confirmSubscription(token: string): Promise<NewsletterState> {
  return sendToken(
    '/api/v1/newsletter/confirm',
    token,
    'Votre inscription est confirmée. Vous recevrez la prochaine lettre d’information.',
  );
}

// Désinscrit une adresse (lien du courriel).
export async function unsubscribe(token: string): Promise<NewsletterState> {
  return sendToken(
    '/api/v1/newsletter/unsubscribe',
    token,
    'Votre adresse est désinscrite. Vous ne recevrez plus la lettre d’information.',
  );
}
