// Conversion uniforme des erreurs : « application/problem+json » (RFC 9457) ou erreur GraphQL.

// Outils NestJS.
import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
// Route Express trouvée.
import { routeOf } from '../telemetry/http.js';
// Signalement des erreurs.
import { ErrorReporterService } from '../infra/error-reporter.service.js';
// Type de contexte GraphQL.
import type { GqlContextType } from '@nestjs/graphql';
// Erreurs Prisma connues.
import { Prisma } from '@ortm/database';
// Types Express.
import type { Request, Response } from 'express';
// Erreur GraphQL standard.
import { GraphQLError } from 'graphql';
// Erreur applicative.
import { AppError, type FieldError } from './errors.js';
// Contexte de requête.
import { currentContext } from './request-context.js';

// Représentation normalisée d'une erreur.
interface Problem {
  // Statut HTTP.
  status: number;
  // Code stable.
  code: string;
  // Message présentable.
  detail: string;
  // Erreurs par champ.
  errors: FieldError[];
}

// Codes associés aux erreurs HTTP levées par le cadriciel lui-même.
const HTTP_CODES: Record<number, string> = {
  400: 'REQUETE_INVALIDE',
  401: 'NON_AUTHENTIFIE',
  403: 'INTERDIT',
  404: 'INTROUVABLE',
  405: 'METHODE_INTERDITE',
  409: 'CONFLIT',
  413: 'TROP_VOLUMINEUX',
  415: 'FORMAT_NON_PRIS_EN_CHARGE',
  429: 'TROP_DE_REQUETES',
};

// Messages français associés.
const HTTP_MESSAGES: Record<number, string> = {
  400: 'Requête invalide',
  401: 'Authentification requise',
  403: 'Opération non autorisée',
  404: 'Ressource introuvable',
  405: 'Méthode non permise',
  409: 'Conflit',
  413: 'Contenu trop volumineux',
  415: 'Format non pris en charge',
  429: 'Trop de requêtes, réessayez plus tard',
};

// Traduit n'importe quelle erreur.
export function toProblem(error: unknown): Problem {
  // Erreur métier : déjà complète.
  if (error instanceof AppError)
    return {
      status: error.status,
      code: error.code,
      detail: error.message,
      errors: error.errors,
    };
  // Erreur du cadriciel : le message interne n'est pas divulgué.
  if (error instanceof HttpException) {
    // Statut d'origine.
    const status = error.getStatus();
    // Traduction.
    return {
      status,
      code: HTTP_CODES[status] ?? 'ERREUR',
      detail: HTTP_MESSAGES[status] ?? 'Erreur',
      errors: [],
    };
  }
  // Erreurs de base de données reconnues.
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // Violation d'unicité.
    if (error.code === 'P2002')
      return {
        status: 409,
        code: 'DOUBLON',
        detail: 'Cette valeur existe déjà',
        errors: [],
      };
    // Référence vers un élément inexistant ou encore utilisé.
    if (error.code === 'P2003')
      return {
        status: 409,
        code: 'REFERENCE',
        detail: 'Un élément lié est inexistant ou encore utilisé',
        errors: [],
      };
    // Enregistrement absent.
    if (error.code === 'P2025')
      return {
        status: 404,
        code: 'INTROUVABLE',
        detail: 'Ressource introuvable',
        errors: [],
      };
  }
  // Erreurs HTTP d'Express (corps JSON illisible ou trop gros).
  const status = (error as { status?: unknown })?.status;
  // Seules les erreurs du client sont relayées.
  if (typeof status === 'number' && status >= 400 && status < 500)
    return {
      status,
      code: HTTP_CODES[status] ?? 'ERREUR',
      detail: HTTP_MESSAGES[status] ?? 'Requête invalide',
      errors: [],
    };
  // Tout le reste est une erreur interne, sans détail pour l'extérieur.
  return {
    status: 500,
    code: 'ERREUR_INTERNE',
    detail: 'Une erreur interne est survenue',
    errors: [],
  };
}

// Filtre global.
@Catch()
export class ProblemFilter implements ExceptionFilter {
  // Journal technique.
  private readonly logger = new Logger('Erreur');

  // NestJS nous fournit le service de signalement.
  constructor(private readonly errors: ErrorReporterService) {}

  // Traite toute erreur non interceptée.
  catch(error: unknown, host: ArgumentsHost): unknown {
    // Traduction.
    const problem = toProblem(error);
    // Corrélation.
    const requestId = currentContext()?.requestId;
    // Protocole de la requête.
    const graphql = host.getType<GqlContextType>() === 'graphql';
    // Seules les erreurs internes sont journalisées avec leur pile, et signalées.
    if (problem.status >= 500) {
      this.logger.error(
        { requestId, err: error },
        error instanceof Error ? error.message : 'Erreur inconnue',
      );
      // Une erreur annoncée (base arrêtée, YouTube en panne) porte déjà son code ; les autres
      // gardent le leur, celui de Prisma par exemple.
      const request = graphql ? null : host.switchToHttp().getRequest<Request>();
      this.errors.report(error, {
        source: graphql ? 'graphql' : 'http',
        method: request?.method ?? 'POST',
        route: request ? routeOf(request) : '/graphql',
        status: problem.status,
      });
    }
    // GraphQL : l'erreur est renvoyée dans le champ « errors ».
    if (graphql)
      return new GraphQLError(problem.detail, {
        extensions: {
          code: problem.code,
          status: problem.status,
          errors: problem.errors,
          requestId,
        },
      });
    // REST : réponse problem+json.
    const response = host.switchToHttp().getResponse<Response>();
    // Réponse déjà commencée (téléchargement interrompu) : rien à ajouter.
    if (response.headersSent) return response.end();
    // On écrit la réponse.
    return (
      response
        .status(problem.status)
        .type('application/problem+json')
        // Une erreur ne doit jamais être mise en cache.
        .setHeader('cache-control', 'no-store')
        .send(
          JSON.stringify({
            type: 'about:blank',
            title: HTTP_MESSAGES[problem.status] ?? 'Erreur interne',
            status: problem.status,
            code: problem.code,
            detail: problem.detail,
            errors: problem.errors,
            requestId,
          }),
        )
    );
  }
}
