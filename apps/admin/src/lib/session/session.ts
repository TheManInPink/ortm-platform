// Règles de la session du back-office : noms et options des cookies, lecture de l'expiration
// du jeton d'accès, jeton anti-CSRF et adresse de retour après la connexion.
// Ce fichier sert au proxy, aux route handlers du BFF et aux pages serveur. Il ne contient aucun
// secret : les jetons eux-mêmes ne quittent jamais le serveur Next.js.

// Type des cookies d'une réponse Next.js.
import type { NextResponse } from 'next/server';
// Type des jetons renvoyés par l'API.
import type { TokenPair } from '../types';

// Cookie du jeton d'accès (15 minutes). Le préfixe « __Host- » oblige le navigateur à le
// refuser s'il n'est pas Secure, s'il vise un autre chemin que « / » ou s'il nomme un domaine :
// un sous-domaine ne peut donc pas le remplacer.
export const ACCESS_COOKIE = '__Host-ortm-acces';
// Cookie du jeton de renouvellement (14 jours au plus, à usage unique).
export const REFRESH_COOKIE = '__Host-ortm-session';
// Cookie du jeton anti-CSRF. Lui aussi est HttpOnly : la page reçoit sa valeur du serveur.
export const CSRF_COOKIE = '__Host-ortm-csrf';
// En-tête dans lequel le navigateur renvoie le jeton anti-CSRF.
export const CSRF_HEADER = 'x-csrf-token';

// Options communes : invisible pour JavaScript (HttpOnly), seulement en HTTPS (Secure), et
// jamais envoyé par un formulaire posté depuis un autre site (SameSite=Lax).
export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} as const;

// Marge avant l'expiration du jeton d'accès : on le renouvelle 30 secondes avant la fin, pour
// qu'il ne meure pas pendant le trajet jusqu'à l'API.
const EXPIRY_MARGIN_MS = 30_000;

// Cookies d'une réponse (NextResponse.cookies).
type ResponseCookies = NextResponse['cookies'];

// Durée de vie de la session en jours. On reprend la variable de l'API (14 par défaut) :
// l'API reste seule juge, ce cookie ne fait que disparaître en même temps qu'elle.
export function sessionDays(): number {
  // Valeur lue dans l'environnement du serveur.
  const days = Number(process.env['REFRESH_TOKEN_TTL_DAYS']);
  // Valeur absente ou fausse : 14 jours, comme l'API.
  return Number.isInteger(days) && days > 0 ? days : 14;
}

// Date d'expiration d'un jeton d'accès, en millisecondes, lue dans le JWT. On ne vérifie pas
// la signature : c'est le travail de l'API. On veut seulement savoir s'il faut le renouveler.
export function accessExpiry(token: string): number | null {
  // Un JWT a trois parties séparées par des points.
  const payload = token.split('.')[1];
  // Pas de partie centrale : ce n'est pas un JWT.
  if (!payload) return null;
  try {
    // La partie centrale est du JSON en base64url.
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(base64)) as { exp?: unknown };
    // « exp » est en secondes.
    return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
  } catch {
    // Contenu illisible.
    return null;
  }
}

// Le jeton d'accès est-il encore utilisable pendant au moins 30 secondes ?
export function isAccessFresh(token: string | undefined, now = Date.now()): boolean {
  // Pas de jeton : il faut le renouveler.
  if (!token) return false;
  // Date d'expiration lue dans le jeton.
  const expiry = accessExpiry(token);
  // Illisible ou bientôt expiré.
  return expiry !== null && expiry - EXPIRY_MARGIN_MS > now;
}

// Nouveau jeton anti-CSRF : 32 octets aléatoires en base64url (43 caractères).
export function newCsrfToken(): string {
  // Octets tirés par le générateur cryptographique.
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  // Conversion en base64url, sans remplissage.
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// Un jeton anti-CSRF a-t-il la bonne forme ?
export function isCsrfToken(value: string | undefined | null): value is string {
  // Exactement 43 caractères base64url.
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
}

// Compare deux textes sans s'arrêter au premier caractère différent, pour que le temps de
// réponse ne révèle rien du jeton attendu.
export function sameToken(left: string, right: string): boolean {
  // Longueurs différentes : faux tout de suite (la longueur du jeton n'est pas un secret).
  if (left.length !== right.length) return false;
  // On accumule les différences de chaque caractère.
  let difference = 0;
  for (let index = 0; index < left.length; index++)
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  // Zéro seulement si tout est identique.
  return difference === 0;
}

// Adresse de retour après la connexion. Seul un chemin du back-office est accepté : une adresse
// comme « //site-pirate.example » ou « https://... » renverrait l'utilisateur ailleurs.
export function safeNext(value: string | null | undefined): string {
  // Un seul « / » au début, et ni barre oblique inverse ni caractère de contrôle.
  if (value && /^\/(?![/\\])[^\\\s]*$/.test(value) && !value.startsWith('/connexion')) return value;
  // Sinon, le tableau de bord.
  return '/';
}

// Écrit les cookies de session après une connexion ou un renouvellement.
export function writeSession(cookies: ResponseCookies, tokens: TokenPair): void {
  // Jeton d'accès : il disparaît du navigateur quand il expire.
  cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    ...COOKIE_OPTIONS,
    maxAge: tokens.expiresIn,
  });
  // Jeton de renouvellement : il dure autant que la session côté API.
  cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    ...COOKIE_OPTIONS,
    maxAge: sessionDays() * 86_400,
  });
}

// Efface les cookies de session. On ne peut pas utiliser cookies.delete() : l'en-tête qu'il
// produit n'a pas l'attribut Secure, et le navigateur refuse alors de toucher à un cookie
// « __Host- ». On écrit donc une valeur vide qui expire tout de suite, avec les mêmes options.
export function clearSession(cookies: ResponseCookies): void {
  // Les deux jetons.
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE])
    cookies.set(name, '', { ...COOKIE_OPTIONS, maxAge: 0 });
}

// Écrit le cookie anti-CSRF.
export function writeCsrf(cookies: ResponseCookies, token: string): void {
  // Même durée que la session, pour qu'il ne disparaisse pas pendant qu'on travaille.
  cookies.set(CSRF_COOKIE, token, { ...COOKIE_OPTIONS, maxAge: sessionDays() * 86_400 });
}
