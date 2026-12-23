// Signale les erreurs graves à GlitchTip (ou Sentry), avec l'identifiant de la requête en cours.
// Sans SENTRY_DSN, rien ne part : les erreurs restent seulement dans les journaux.

// Outils NestJS.
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
// Trace en cours.
import { trace } from '@opentelemetry/api';
// Client commun aux trois projets, qui ne laisse passer que des champs sans donnée personnelle.
import {
  createErrorReporter,
  type ErrorReporter,
  type ErrorTags,
} from '@ortm/observability/server';
// Contexte de requête.
import { currentContext } from '../common/request-context.js';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Service de signalement.
@Injectable()
export class ErrorReporterService implements OnApplicationShutdown {
  // Client réglé par la configuration.
  private readonly reporter: ErrorReporter;

  // Crée le client.
  constructor(@Inject(ENV) env: Env) {
    this.reporter = createErrorReporter({
      dsn: env.SENTRY_DSN,
      service: 'api',
      environment: env.APP_ENV,
      release: env.RELEASE,
    });
  }

  // Signale une erreur. L'identifiant de la requête et celui de la trace sont ajoutés tout seuls :
  // on retrouve ainsi la même erreur dans les journaux et dans les traces.
  report(error: unknown, tags: ErrorTags = {}): void {
    this.reporter.capture(error, {
      requestId: currentContext()?.requestId,
      traceId: trace.getActiveSpan()?.spanContext().traceId,
      ...tags,
    });
  }

  // Attend la fin des envois.
  async flush(): Promise<void> {
    await this.reporter.flush();
  }

  // À l'arrêt de l'API, les dernières erreurs partent avant la fin du programme.
  async onApplicationShutdown(): Promise<void> {
    await this.flush();
  }
}
