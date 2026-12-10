// Renouvellement automatique des jetons.
// Le jeton de renouvellement ne sert qu'une fois : l'API le remplace à chaque appel, et ferme la
// session si un ancien jeton revient plus de 10 secondes après (signe d'un vol). Or un même
// navigateur envoie souvent plusieurs requêtes en même temps (une page et ses préchargements).
// Elles arriveraient toutes avec le même jeton. Pour éviter ça, ce module ne lance qu'un seul
// renouvellement par jeton : les requêtes simultanées attendent le même résultat, et celles qui
// arrivent juste après le reçoivent aussi pendant 10 secondes.

// Jetons renvoyés par l'API.
import type { TokenPair } from '../types';
// Appel à l'API et en-têtes.
import { fetchApi, upstreamHeaders } from './upstream';

// Résultat d'un renouvellement.
export type RefreshOutcome =
  // Nouveaux jetons à écrire dans les cookies.
  | { kind: 'renouvele'; tokens: TokenPair }
  // Session fermée ou expirée : il faut se reconnecter.
  | { kind: 'invalide' }
  // Un autre serveur vient de renouveler la même session : on ne touche à rien.
  | { kind: 'conflit' }
  // L'API ne répond pas : on garde les cookies et on réessaiera plus tard.
  | { kind: 'indisponible' };

// Durée pendant laquelle un résultat est réutilisé, la même que la tolérance de l'API.
const REUSE_MS = 10_000;

// Renouvellements en cours, par jeton présenté.
const pending = new Map<string, Promise<RefreshOutcome>>();
// Résultats récents, par jeton présenté.
const recent = new Map<string, { outcome: RefreshOutcome; until: number }>();

// Demande de nouveaux jetons à l'API, une seule fois par jeton présenté.
export function refreshTokens(refreshToken: string, source: Headers): Promise<RefreshOutcome> {
  // On oublie les résultats trop anciens.
  const now = Date.now();
  for (const [token, entry] of recent) if (entry.until <= now) recent.delete(token);
  // Résultat récent : réutilisé tel quel.
  const known = recent.get(refreshToken);
  if (known) return Promise.resolve(known.outcome);
  // Renouvellement déjà en route : on attend le même.
  const running = pending.get(refreshToken);
  if (running) return running;
  // Sinon, on le lance.
  const promise = callRefresh(refreshToken, source)
    .then((outcome) => {
      // Un succès ou un refus net est gardé 10 secondes pour les requêtes suivantes.
      if (outcome.kind === 'renouvele' || outcome.kind === 'invalide')
        recent.set(refreshToken, { outcome, until: Date.now() + REUSE_MS });
      return outcome;
    })
    // Le renouvellement est terminé, quelle que soit l'issue.
    .finally(() => pending.delete(refreshToken));
  // Les requêtes suivantes attendront cette promesse.
  pending.set(refreshToken, promise);
  return promise;
}

// Appel réel à /auth/refresh.
async function callRefresh(refreshToken: string, source: Headers): Promise<RefreshOutcome> {
  try {
    // En-têtes du visiteur, sans jeton d'accès.
    const headers = upstreamHeaders(source);
    headers.set('content-type', 'application/json');
    // Demande de rotation.
    const response = await fetchApi('/auth/refresh', {
      method: 'POST',
      headers,
      body: JSON.stringify({ refreshToken }),
    });
    // Succès : nouveaux jetons.
    if (response.ok) return { kind: 'renouvele', tokens: (await response.json()) as TokenPair };
    // Renouvellement simultané sur un autre serveur.
    if (response.status === 409) return { kind: 'conflit' };
    // Session invalide, ou jeton mal formé (400).
    if (response.status === 401 || response.status === 400) return { kind: 'invalide' };
    // Autre réponse (429, 5xx) : on considère l'API comme indisponible pour l'instant.
    return { kind: 'indisponible' };
  } catch {
    // Réseau coupé ou délai dépassé.
    return { kind: 'indisponible' };
  }
}

// Vide les mémoires du module. Réservé aux tests.
export function forgetRefreshes(): void {
  // Les deux tables.
  pending.clear();
  recent.clear();
}
