// Validation des entrées par schémas Zod (Standard Schema), pour REST comme pour GraphQL.

// Validation native de NestJS 12.
import { StandardSchemaValidationPipe } from '@nestjs/common';
// Type générique de schéma.
import type { z } from 'zod';
// Erreur 400 et erreurs par champ.
import { badRequest, type FieldError } from './errors.js';

// Forme commune d'un problème de validation.
interface Issue {
  // Message.
  readonly message: string;
  // Chemin du champ, sous forme de clés ou de segments.
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
}

// Convertit les problèmes de validation en erreurs par champ.
export function toFieldErrors(issues: readonly Issue[]): FieldError[] {
  // Nombre d'erreurs borné pour limiter la taille de la réponse.
  return issues.slice(0, 50).map((issue) => ({
    // Reconstitue le chemin avec des points.
    field: (issue.path ?? [])
      .map((segment) => String(typeof segment === 'object' ? segment.key : segment))
      .join('.'),
    // Message d'origine.
    message: issue.message,
  }));
}

// Erreur 400 normalisée.
const invalid = (issues: readonly Issue[]) =>
  badRequest('Certaines données sont invalides', 'VALIDATION', toFieldErrors(issues));

// Valide les paramètres REST déclarés avec l'option « schema ».
export const validationPipe = () => new StandardSchemaValidationPipe({ exceptionFactory: invalid });

// Valide explicitement une donnée (utilisé par GraphQL et le téléversement).
export function validate<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  // Validation sans exception.
  const result = schema.safeParse(value);
  // Échec : même format d'erreur que REST.
  if (!result.success) throw invalid(result.error.issues);
  // Succès : valeur normalisée.
  return result.data;
}
