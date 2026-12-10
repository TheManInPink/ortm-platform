// Fabrication de requêtes Next.js pour tester le proxy et les route handlers du BFF.

// Requête Next.js.
import { NextRequest } from 'next/server';

// Origine du back-office dans ces tests.
export const ORIGIN = 'http://localhost:3001';

// Options d'une requête de test.
interface RequestOptions {
  // Méthode HTTP (GET par défaut).
  method?: string;
  // Cookies envoyés par le navigateur.
  cookies?: Record<string, string>;
  // Autres en-têtes.
  headers?: Record<string, string>;
  // Corps de la requête.
  body?: string;
}

// Requête du navigateur vers le back-office.
export function nextRequest(path: string, options: RequestOptions = {}): NextRequest {
  // En-tête Cookie construit à partir de la liste.
  const cookie = Object.entries(options.cookies ?? {})
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return new NextRequest(`${ORIGIN}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      // Hôte demandé : sert à vérifier l'origine des requêtes.
      host: 'localhost:3001',
      // Adresse du visiteur, ajoutée par Next.js ou par le proxy devant lui.
      'x-forwarded-for': '203.0.113.7',
      ...(cookie ? { cookie } : {}),
      ...options.headers,
    },
    body: options.body,
  });
}

// En-têtes d'une requête envoyée par une page du back-office lui-même.
export function sameOrigin(csrf: string): Record<string, string> {
  return { origin: ORIGIN, 'sec-fetch-site': 'same-origin', 'x-csrf-token': csrf };
}

// Cookies écrits par une réponse, par nom, avec leurs attributs bruts.
export function setCookies(response: Response): Map<string, string> {
  // Chaque en-tête Set-Cookie commence par « nom=valeur ».
  const cookies = new Map<string, string>();
  for (const line of response.headers.getSetCookie())
    cookies.set(line.slice(0, line.indexOf('=')), line);
  return cookies;
}
