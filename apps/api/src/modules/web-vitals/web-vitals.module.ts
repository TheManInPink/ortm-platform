// Mesures de vitesse du site public (Web Vitals), prises dans le navigateur des visiteurs. Le
// site les envoie ici par petits lots, et l'API en fait des histogrammes OpenTelemetry. Rien
// n'est écrit en base, et une mesure ne contient que son nom, sa valeur et le type de page.

// Outils NestJS.
import { Body, Controller, HttpCode, Inject, Injectable, Module, Post } from '@nestjs/common';
// Documentation OpenAPI.
import { ApiOperation, ApiTags } from '@nestjs/swagger';
// Métriques.
import { metrics, type Histogram } from '@opentelemetry/api';
// Forme des mesures, partagée avec le site.
import { webVitalsSchema, type WebVitals } from '@ortm/domain';
// Politique d'accès.
import { Public } from '../../common/decorators.js';
// Refus.
import { forbidden } from '../../common/errors.js';
// Contexte de requête.
import { currentContext } from '../../common/request-context.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Nom commun.
import { TELEMETRY_NAME } from '../../telemetry/telemetry.js';

// Bornes des durées, en millisecondes. Elles contiennent les seuils officiels de chaque mesure
// (LCP 2500 et 4000, INP 200 et 500, FCP 1800 et 3000, TTFB 800 et 1800) : on peut donc lire
// exactement la part des visites « bonnes » ou « mauvaises ».
const DURATION_BUCKETS = [
  50, 100, 200, 300, 500, 800, 1200, 1800, 2500, 3000, 4000, 6000, 10_000, 20_000,
];
// Bornes du décalage visuel (CLS, sans unité ; seuils 0,1 et 0,25).
const SHIFT_BUCKETS = [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1];

// Range les mesures dans les histogrammes.
@Injectable()
export class WebVitalsService {
  // Durées (LCP, INP, FCP, TTFB).
  private readonly durations: Histogram;
  // Décalage visuel (CLS).
  private readonly shifts: Histogram;

  // Crée les histogrammes (sans effet si OpenTelemetry est éteint).
  constructor() {
    const meter = metrics.getMeter(TELEMETRY_NAME);
    this.durations = meter.createHistogram('ortm.web_vitals.duration', {
      description: 'Vitesse du site mesurée chez les visiteurs (LCP, INP, FCP, TTFB)',
      unit: 'ms',
      advice: { explicitBucketBoundaries: DURATION_BUCKETS },
    });
    this.shifts = meter.createHistogram('ortm.web_vitals.layout_shift', {
      description: 'Décalage visuel des pages du site (CLS)',
      unit: '1',
      advice: { explicitBucketBoundaries: SHIFT_BUCKETS },
    });
  }

  // Enregistre un lot.
  record({ page, metrics: values }: WebVitals): void {
    for (const { name, value } of values)
      (name === 'CLS' ? this.shifts : this.durations).record(value, {
        'web_vital.name': name,
        'web_vital.page': page,
      });
  }
}

// Point d'accès, appelé par le serveur du site et non par le navigateur.
@ApiTags('Supervision')
@Public()
@Controller('web-vitals')
export class WebVitalsController {
  // NestJS nous fournit la configuration et le service.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly vitals: WebVitalsService,
  ) {}

  // Réception d'un lot de mesures.
  @Post()
  @HttpCode(204)
  @ApiOperation({ summary: 'Recevoir les mesures de vitesse du site (réservé à son serveur)' })
  record(@Body({ schema: webVitalsSchema }) body: WebVitals): void {
    // Seul le serveur du site connaît le secret partagé : personne d'autre ne peut fausser les
    // mesures. Sans secret (poste local), la route reste ouverte.
    if (this.env.BFF_SHARED_SECRET && !currentContext()?.trustedServer)
      throw forbidden('Route réservée au serveur du site');
    this.vitals.record(body);
  }
}

// On déclare le module.
@Module({
  controllers: [WebVitalsController],
  providers: [WebVitalsService],
})
export class WebVitalsModule {}
