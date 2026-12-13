// En-têtes qui disent à l'API pour qui le serveur Next.js l'appelle.
// Vue de l'API, toutes les requêtes du site viennent de l'adresse du serveur Next.js. Sans ces
// en-têtes, ses limites de débit (par exemple 5 inscriptions par minute) bloqueraient tous les
// visiteurs en même temps. Le serveur présente donc le secret partagé BFF_SHARED_SECRET :
// - avec l'adresse du visiteur, quand il agit pour lui (inscription, recherche, redirection) ;
// - seul, quand il lit pour lui-même pour remplir son cache. L'API compte alors ces lectures à
//   part, avec un plafond plus haut.
// Même principe que le BFF du back-office (apps/admin/src/lib/session/upstream.ts).

// Adresse IP du visiteur, si le serveur peut la connaître.
// Next.js recopie l'adresse de la connexion dans « x-forwarded-for » seulement quand l'en-tête
// manque. Derrière un hébergeur ou un proxy, c'est lui qui l'écrit : on prend alors la dernière
// adresse de la liste, celle ajoutée par le proxy le plus proche.
export function clientIp(source: Headers): string | null {
  // Dernière adresse de la liste « client, proxy1, proxy2 ».
  const last = source.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  // Une adresse IPv4 ou IPv6 ne contient que ces caractères.
  if (last && /^[0-9a-fA-F:.]{2,45}$/.test(last)) return last;
  // Sinon, l'en-tête posé par certains proxys, avec le même contrôle.
  const real = source.get('x-real-ip')?.trim();
  return real && /^[0-9a-fA-F:.]{2,45}$/.test(real) ? real : null;
}

// En-tête des lectures que le serveur fait pour lui-même (cache des pages). La valeur ne change
// jamais d'une requête à l'autre : c'est important, parce que Next.js met les en-têtes dans la
// clé de son cache. L'adresse du visiteur, elle, créerait une copie du cache par visiteur.
export function serverHeaders(): Record<string, string> {
  // Sans secret configuré, l'API compte ces lectures comme celles d'un visiteur.
  const secret = process.env['BFF_SHARED_SECRET'];
  return secret ? { 'x-bff-key': secret } : {};
}

// En-têtes à joindre à un appel fait pour un visiteur.
export function visitorHeaders(source: Headers): Record<string, string> {
  // Identifiant de corrélation posé par proxy.ts, pour relier les journaux, puis le secret.
  const headers: Record<string, string> = {
    'x-request-id': source.get('x-request-id') ?? crypto.randomUUID(),
    ...serverHeaders(),
  };
  // L'API ne croit l'adresse que si elle vient avec le secret partagé. Si on ne la connaît pas,
  // l'appel est compté pour le serveur, comme une lecture du cache.
  const ip = clientIp(source);
  if (headers['x-bff-key'] && ip) headers['x-client-ip'] = ip;
  return headers;
}
