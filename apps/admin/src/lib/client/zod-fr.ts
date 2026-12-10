// Messages d'erreur de Zod en français pour les formulaires du back-office.
// Les schémas de @ortm/domain donnent déjà leurs messages pour les règles métier (« Champ
// obligatoire », « 12 caractères au minimum »...). Ce fichier traduit tous les autres.
// Il suffit de l'importer une fois : la configuration de Zod est globale.

// Bibliothèque de validation (le même exemplaire que celui de @ortm/domain).
import { z } from 'zod';

// Traduction française fournie par Zod, pour tous les cas.
z.config(z.locales.fr());

// Phrases plus simples pour les cas les plus courants des formulaires.
z.config({
  customError: (issue) => {
    // Texte trop court (un champ vide est simplement obligatoire).
    if (issue.code === 'too_small' && issue.origin === 'string')
      return Number(issue.minimum) <= 1 || issue.input === ''
        ? 'Champ obligatoire'
        : `${String(issue.minimum)} caractères au minimum`;
    // Texte trop long.
    if (issue.code === 'too_big' && issue.origin === 'string')
      return `${String(issue.maximum)} caractères au maximum`;
    // Trop d'éléments choisis (catégories).
    if (issue.code === 'too_big' && issue.origin === 'array')
      return `${String(issue.maximum)} choix au maximum`;
    // Sinon, la traduction de Zod.
    return undefined;
  },
});
