// Changement de page avec un rechargement complet (après une connexion, une déconnexion ou
// un écran obligatoire du compte). Toute la page repart de zéro avec la nouvelle session.
// La fonction est à part pour que les tests puissent la remplacer : le faux navigateur des
// tests (jsdom) ne sait pas changer de page.

// Charge l'adresse donnée.
export function navigateTo(url: string): void {
  // Navigation classique du navigateur.
  window.location.assign(url);
}
