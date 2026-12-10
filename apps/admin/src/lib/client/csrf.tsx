'use client';
// Jeton anti-CSRF disponible dans tous les composants client.
// Le layout (composant serveur) lit le cookie HttpOnly et passe sa valeur ici. Les formulaires
// la renvoient dans l'en-tête x-csrf-token. Un autre site ne peut pas lire cette valeur.

// Contexte React.
import { createContext, useCallback, useContext, type ReactNode } from 'react';
// Appel du BFF.
import { bffRequest, type BffInit } from './bff';

// Contexte : le jeton, vide tant qu'aucun fournisseur n'est monté.
const CsrfContext = createContext('');

// Fournisseur, placé dans le layout.
export function CsrfProvider({ token, children }: { token: string; children: ReactNode }) {
  // On rend le jeton disponible aux composants enfants.
  return <CsrfContext.Provider value={token}>{children}</CsrfContext.Provider>;
}

// Jeton anti-CSRF de la page.
export function useCsrfToken(): string {
  // Lecture du contexte.
  return useContext(CsrfContext);
}

// Fonction d'appel du BFF qui ajoute toute seule le jeton anti-CSRF.
export function useBff() {
  // Jeton de la page.
  const token = useCsrfToken();
  // Même fonction tant que le jeton ne change pas.
  return useCallback(
    <T,>(path: string, init?: BffInit) => bffRequest<T>(token, path, init),
    [token],
  );
}
