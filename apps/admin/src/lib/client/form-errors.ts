// Rattache les erreurs de l'API aux champs d'un formulaire React Hook Form.
// L'API renvoie la liste des champs refusés (« title », « grants.0.permission »...) : chaque
// message s'affiche sous le bon champ, et le message général reste pour le haut du formulaire.

// Type de la fonction setError de React Hook Form.
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
// Erreur du BFF.
import { BffError } from './bff';

// Place les erreurs par champ, puis renvoie vrai s'il y en avait au moins une.
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  // Champs de l'API et champ du formulaire qui leur correspond.
  fields: Record<string, Path<T>>,
  setError: UseFormSetError<T>,
): boolean {
  // Seules les erreurs du BFF ont des erreurs par champ.
  if (!(error instanceof BffError)) return false;
  let found = false;
  for (const item of error.errors) {
    // Premier morceau du chemin : « grants.0.permission » devient « grants ».
    const field = fields[item.field.split('.')[0] ?? ''];
    if (!field) continue;
    setError(field, { message: item.message });
    found = true;
  }
  return found;
}
