// Classes Tailwind communes aux formulaires et aux boutons du back-office.
// Elles n'utilisent que les couleurs du thème de @ortm/ui, dont les contrastes sont vérifiés.

// Base de tous les boutons : taille, focus visible et aspect désactivé pendant un envoi.
const button =
  'inline-flex items-center justify-center rounded px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';

// Bouton principal (enregistrer, se connecter).
export const primaryButton = `${button} bg-vert-700 text-papier hover:bg-vert-900`;
// Bouton secondaire (annuler, recharger).
export const secondaryButton = `${button} border border-encre-douce/40 bg-papier text-encre hover:bg-fond`;
// Bouton d'une action destructive (archiver, supprimer).
export const dangerButton = `${button} bg-rouge-700 text-papier hover:bg-rouge-900`;

// Étiquette d'un champ.
export const labelClass = 'block font-semibold text-encre';
// Champ de saisie, avec une bordure rouge quand il est invalide.
export const inputClass =
  'mt-1 block w-full rounded border border-encre-douce/50 bg-papier px-3 py-2 text-encre aria-invalid:border-rouge-700';
// Aide sous un champ.
export const hintClass = 'mt-1 text-sm text-encre-douce';
// Erreur sous un champ.
export const fieldErrorClass = 'mt-1 text-sm font-semibold text-rouge-700';
// Message d'erreur général d'un formulaire.
export const alertClass = 'rounded border border-rouge-700 bg-rouge-50 p-3 text-rouge-900';
// Message de réussite.
export const successClass = 'rounded border border-vert-700 bg-vert-50 p-3 text-vert-900';
// Lien dans le texte.
export const linkClass = 'font-semibold text-vert-700 underline hover:text-vert-900';
