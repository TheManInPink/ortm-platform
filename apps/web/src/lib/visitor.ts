// En-têtes qui transmettent à l'API l'adresse du visiteur, quand le serveur Next.js l'appelle
// pour lui (inscription à la lettre d'information).
// Même principe que le BFF du back-office (apps/admin/src/lib/session/upstream.ts) : sans ces
// en-têtes, l'API verrait toutes les inscriptions venir du serveur Next.js, et sa limite
// (5 demandes par minute) bloquerait tout le monde en même temps.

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

// En-têtes à joindre à l'appel de l'API.
export function visitorHeaders(source: Headers): Record<string, string> {
  // Identifiant de corrélation posé par proxy.ts, pour relier les journaux.
  const headers: Record<string, string> = {
    'x-request-id': source.get('x-request-id') ?? crypto.randomUUID(),
  };
  // L'API ne croit l'adresse que si elle vient avec le secret partagé.
  const secret = process.env['BFF_SHARED_SECRET'];
  const ip = clientIp(source);
  if (secret && ip) {
    headers['x-bff-key'] = secret;
    headers['x-client-ip'] = ip;
  }
  return headers;
}
