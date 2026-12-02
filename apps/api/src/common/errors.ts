// Erreurs métier : un code stable, un statut HTTP et un message français présentable.

// Erreur associée à un champ de formulaire.
export interface FieldError {
  // Chemin du champ, par exemple « categoryIds.0 ».
  field: string;
  // Message affichable.
  message: string;
}

// Erreur applicative, convertie en « problem+json » (RFC 9457) ou en erreur GraphQL.
export class AppError extends Error {
  // Construit une erreur.
  constructor(
    // Statut HTTP.
    readonly status: number,
    // Code stable utilisable par les clients.
    readonly code: string,
    // Message français.
    message: string,
    // Erreurs par champ.
    readonly errors: FieldError[] = [],
  ) {
    // Initialise l'erreur standard.
    super(message);
    // Nom lisible dans les journaux.
    this.name = 'AppError';
  }
}

// 400 : données invalides.
export const badRequest = (message: string, code = 'REQUETE_INVALIDE', errors: FieldError[] = []) =>
  new AppError(400, code, message, errors);
// 401 : authentification absente ou invalide.
export const unauthorized = (message = 'Authentification requise', code = 'NON_AUTHENTIFIE') =>
  new AppError(401, code, message);
// 403 : droit insuffisant.
export const forbidden = (message = 'Opération non autorisée', code = 'INTERDIT') =>
  new AppError(403, code, message);
// 404 : ressource absente, ou dont on ne doit pas révéler l'existence.
export const notFound = (message = 'Ressource introuvable') =>
  new AppError(404, 'INTROUVABLE', message);
// 409 : conflit d'état ou de version.
export const conflict = (message: string, code = 'CONFLIT') => new AppError(409, code, message);
// 502 : service externe indisponible.
export const badGateway = (message: string, code = 'SERVICE_EXTERNE') =>
  new AppError(502, code, message);
