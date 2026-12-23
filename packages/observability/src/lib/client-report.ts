// Signalement d'une erreur survenue dans le navigateur : la forme échangée entre la page et le
// serveur Next.js du même site. Le navigateur n'envoie rien à GlitchTip lui-même : il n'en
// connaît ni l'adresse ni la clé, et GlitchTip ne voit jamais l'adresse IP du visiteur.

// Contenu d'un signalement.
export interface ClientReport {
  // Nom de l'erreur (TypeError...).
  name: string;
  // Message d'origine ; le serveur le nettoie avant de l'envoyer plus loin.
  message: string;
  // Pile d'appels du navigateur.
  stack?: string;
  // Page ouverte, sans ses paramètres.
  page: string;
  // Où l'erreur a été attrapée : « navigateur » (fenêtre) ou « page » (page d'erreur).
  source: string;
  // Identifiant de la requête qui a chargé la page.
  requestId?: string;
}

// Taille maximale de chaque champ.
const LIMITS = { name: 80, message: 1000, stack: 8000, page: 300, source: 20, requestId: 64 };
// Champs facultatifs.
const OPTIONAL = new Set(['stack', 'requestId']);

// Vérifie un signalement reçu. Renvoie null si sa forme n'est pas la bonne : la route est
// publique, n'importe qui peut lui envoyer n'importe quoi.
export function parseClientReport(input: unknown): ClientReport | null {
  // Un objet simple.
  if (typeof input !== 'object' || input === null) return null;
  const source = input as Record<string, unknown>;
  const report: Record<string, string> = {};
  for (const [name, max] of Object.entries(LIMITS)) {
    const value = source[name];
    // Champ facultatif absent.
    if (value === undefined && OPTIONAL.has(name)) continue;
    // Tout le reste est un texte, coupé à sa taille maximale.
    if (typeof value !== 'string') return null;
    report[name] = value.slice(0, max);
  }
  return report as unknown as ClientReport;
}
