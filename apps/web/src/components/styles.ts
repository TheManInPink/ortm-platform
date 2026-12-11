// Classes Tailwind communes au site public. Elles n'utilisent que les couleurs du thème de
// @ortm/ui, dont les contrastes sont vérifiés par un test.

// Largeur et marges de toutes les zones de page.
export const container = 'mx-auto w-full max-w-6xl px-4';

// Base de tous les boutons : taille suffisante au doigt (44 px), focus visible.
const button =
  'inline-flex min-h-11 items-center justify-center rounded px-4 py-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';

// Bouton principal (filtrer, s'inscrire).
export const primaryButton = `${button} bg-vert-700 text-papier hover:bg-vert-900`;
// Bouton secondaire (réinitialiser, pause).
export const secondaryButton = `${button} border border-encre-douce/40 bg-papier text-encre hover:bg-fond`;

// Étiquette d'un champ.
export const labelClass = 'block font-semibold text-encre';
// Champ de saisie ou liste déroulante.
export const inputClass =
  'mt-1 block min-h-11 w-full rounded border border-encre-douce/60 bg-papier px-3 py-2 text-encre aria-invalid:border-rouge-700';

// Lien dans le texte : souligné, pour ne pas dépendre de la seule couleur.
export const linkClass = 'font-semibold text-vert-700 underline hover:text-vert-900';

// Titre principal d'une page.
export const pageTitle = 'text-3xl font-black text-encre sm:text-4xl';
// Titre de section.
export const sectionTitle = 'text-2xl font-bold text-encre';
