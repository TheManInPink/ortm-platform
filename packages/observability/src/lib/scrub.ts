// Nettoyage des textes avant leur envoi au suivi des erreurs. Un message d'erreur peut contenir
// une adresse courriel, une adresse IP, un jeton ou une valeur saisie par quelqu'un : on remplace
// tout ce qui y ressemble par une étiquette. Ces fonctions sont pures (aucun réseau, aucun état).

// Longueur maximale d'un message envoyé.
const MAX_TEXT = 300;
// Longueur lue au départ : au-delà, inutile de faire travailler les expressions régulières.
const MAX_INPUT = 2000;

// Règles appliquées dans l'ordre : motif cherché, puis texte de remplacement.
const RULES: [RegExp, string][] = [
  // Identifiants dans une adresse : postgresql://utilisateur:motdepasse@hote/base.
  [/\b([a-z][a-z0-9+.-]{1,20}:\/\/)[^\s/@"'<>]+@/gi, '$1[identifiants]@'],
  // Paramètres d'une adresse ou d'un chemin : /recherche?nom=... (ils viennent du visiteur).
  [/((?:https?:\/\/|\/)[^\s?"'<>]*)\?[^\s"'<>)]+/g, '$1?[paramètres]'],
  // Adresse courriel.
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[courriel]'],
  // Jeton JWT (trois morceaux, le premier commence toujours par « eyJ »).
  [/\beyJ[\w-]+(?:\.[\w-]*){0,2}/g, '[jeton]'],
  // En-tête d'autorisation recopié dans un message.
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [jeton]'],
  // Secret nommé : « password=... », « token: ... ».
  [
    /\b(mot de passe|password|passwd|secret|token|jeton|api[_-]?key|authorization|cookie|otp)(["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&)}]+)/gi,
    '$1$2[masqué]',
  ],
  // Valeur entre guillemets : PostgreSQL et JSON.parse y recopient ce que la personne a saisi.
  [/"[^"]*"|“[^”]*”|«[^»]*»/g, '[valeur]'],
  // Identifiant UUID (un compte, une session ou un article).
  [/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, '[id]'],
  // Adresse IPv4.
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  // Adresse IPv6 complète (huit groupes) ou abrégée (avec « :: »).
  [/(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi, '[ip]'],
  [
    /(?<![\w:])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?(?![\w:])/gi,
    '[ip]',
  ],
  // Longue suite de lettres et de chiffres : clé d'API, empreinte, jeton opaque.
  [/\b(?=[\w-]*\d)[A-Za-z0-9_-]{24,}/g, '[jeton]'],
  // Numéro de téléphone, ou tout autre nombre de huit chiffres et plus.
  [/(?<![\w.])\+?\d(?:[\s.-]?\d){7,14}(?!\w)/g, '[numéro]'],
];

// Nettoie un message d'erreur. On ne garde que la première ligne écrite : Prisma recopie dans
// les suivantes les données de la requête (courriel, nom...).
export function scrubText(value: unknown): string {
  // Texte borné, première ligne non vide.
  const line =
    String(value ?? '')
      .slice(0, MAX_INPUT)
      .split('\n')
      .map((part) => part.trim())
      .find(Boolean) ?? '';
  // Chaque règle à son tour.
  const clean = RULES.reduce((text, [pattern, label]) => text.replace(pattern, label), line);
  // Longueur finale bornée.
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT)}…` : clean;
}

// Nettoie le chemin d'une page ou d'une route : pas de paramètres, et les identifiants sont
// remplacés. « /comptes/3f2c...?onglet=2 » devient « /comptes/[id] ».
export function scrubPath(value: unknown): string {
  // Chemin seul, sans domaine, paramètres ni ancre.
  const path = String(value ?? '')
    .slice(0, MAX_INPUT)
    .replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '')
    .split(/[?#]/)[0];
  // Mêmes règles que pour un message.
  return scrubText(path || '/');
}

// Raccourcit le chemin d'un fichier de la pile d'appels. Le chemin complet montrerait le nom de
// la session Windows ou l'organisation du serveur : on garde la partie utile du projet.
export function scrubFilename(value: unknown): string {
  // Barres obliques uniformes, sans préfixe « file:// » ni paramètres.
  const file = String(value ?? '')
    .slice(0, MAX_INPUT)
    .replaceAll('\\', '/')
    .replace(/^file:\/+/, '/')
    .split(/[?#]/)[0] as string;
  // Fichier du navigateur : l'adresse sans le domaine suffit.
  if (/^https?:\/\//.test(file)) return file.replace(/^https?:\/\/[^/]+/, '');
  // Module interne de Node.js.
  if (file.startsWith('node:')) return file;
  // Dossiers connus du dépôt et des dépendances : on coupe tout ce qui les précède.
  const known = /(?:^|\/)((?:apps|packages|node_modules|dist|src|\.next)\/.*)$/.exec(file)?.[1];
  // Sinon, seulement le nom du fichier.
  return known ?? file.split('/').at(-1) ?? '';
}
