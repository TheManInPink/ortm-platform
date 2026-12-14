// Module des directs.

// Outils NestJS.
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  Post,
  Query,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  createLiveSchema,
  idParamSchema,
  liveQuerySchema,
  slugParamSchema,
  type CreateLiveInput,
  type LiveQuery,
} from '@ortm/domain';
// Type déduit.
import type { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import { CurrentActor, Public, RequirePermissions } from '../../common/decorators.js';
// Idempotence.
import { Idempotent } from '../../common/idempotency.interceptor.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Médias.
import { MediaModule } from '../media/media.module.js';
// Fournisseurs.
import { FakeLiveProvider, LIVE_PROVIDER, type LiveProvider } from './live-provider.js';
import { YouTubeLiveProvider } from './youtube-provider.js';
// Service.
import { LivesService } from './lives.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;

// Consultation publique.
@ApiTags('Directs et replays (public)')
@Public()
@Controller()
export class PublicLivesController {
  // Service injecté par NestJS.
  constructor(private readonly lives: LivesService) {}

  // Directs en cours et annoncés.
  @Get('lives')
  @Header('cache-control', 'public, max-age=10')
  @ApiOperation({ summary: 'Directs en cours et annoncés' })
  upcoming(@Query({ schema: liveQuerySchema }) query: LiveQuery) {
    // Le service s’en occupe.
    return this.lives.upcoming(query);
  }

  // Directs en cours.
  @Get('lives/current')
  @Header('cache-control', 'public, max-age=10')
  @ApiOperation({ summary: 'Directs en cours' })
  current() {
    // On laisse le service faire le travail.
    return this.lives.current();
  }

  // Replays.
  @Get('replays')
  @Header('cache-control', 'public, max-age=30')
  @ApiOperation({ summary: 'Replays, y compris en préparation' })
  replays(@Query({ schema: liveQuerySchema }) query: LiveQuery) {
    // On laisse le service faire le travail.
    return this.lives.replays(query);
  }

  // Page d'un direct.
  @Get('lives/:slug')
  @Header('cache-control', 'public, max-age=10')
  @ApiOperation({ summary: 'Direct ou replay (même adresse)' })
  get(@Param({ schema: slugParamSchema }) params: z.output<typeof slugParamSchema>) {
    // Tout se passe dans le service.
    return this.lives.getPublic(params.slug);
  }
}

// Régie.
@ApiTags('Administration — directs')
@ApiBearerAuth()
@Controller('admin/lives')
export class AdminLivesController {
  // Service injecté par NestJS.
  constructor(private readonly lives: LivesService) {}

  // Liste.
  @RequirePermissions('live:create')
  @Get()
  @ApiOperation({ summary: 'Lister ses directs (tous avec live:manage)' })
  list(
    @CurrentActor() actor: AuthenticatedActor,
    @Query({ schema: liveQuerySchema }) query: LiveQuery,
  ) {
    // On laisse le service faire le travail.
    return this.lives.listAdmin(actor, query);
  }

  // Planification.
  @RequirePermissions('live:create')
  @Idempotent()
  @Post()
  @ApiOperation({ summary: 'Planifier un direct YouTube' })
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: createLiveSchema }) body: CreateLiveInput,
  ) {
    // Tout se passe dans le service.
    return this.lives.create(actor, body);
  }

  // Un direct.
  @RequirePermissions('live:create')
  @Get(':id')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Lire un de ses directs (tous avec live:manage)' })
  get(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // Le service vérifie que ce direct peut être consulté.
    return this.lives.getAdmin(actor, params.id);
  }

  // Paramètres d'envoi.
  @RequirePermissions('live:operate')
  @Get(':id/ingest')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Adresse et clé de diffusion (consultation auditée)' })
  ingest(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // Tout se passe dans le service.
    return this.lives.ingest(actor, params.id);
  }

  // Test privé.
  @RequirePermissions('live:operate')
  @Post(':id/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Passer en test privé' })
  test(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // On passe la main au service.
    return this.lives.test(actor, params.id);
  }

  // Début.
  @RequirePermissions('live:operate')
  @Post(':id/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Démarrer la diffusion publique' })
  start(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // On passe la main au service.
    return this.lives.start(actor, params.id);
  }

  // Fin.
  @RequirePermissions('live:operate')
  @Post(':id/end')
  @HttpCode(200)
  @ApiOperation({ summary: 'Terminer la diffusion (le replay apparaît aussitôt)' })
  end(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // On passe la main au service.
    return this.lives.end(actor, params.id);
  }

  // Annulation.
  @RequirePermissions('live:operate')
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Annuler un direct jamais diffusé' })
  cancel(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // On laisse le service faire le travail.
    return this.lives.cancel(actor, params.id);
  }
}

// Choisit le fournisseur selon la configuration.
function createProvider(env: Env): LiveProvider {
  // Fournisseur réel : les identifiants ont été vérifiés au démarrage.
  if (
    env.LIVE_PROVIDER === 'youtube' &&
    env.YOUTUBE_CLIENT_ID &&
    env.YOUTUBE_CLIENT_SECRET &&
    env.YOUTUBE_REFRESH_TOKEN
  )
    return new YouTubeLiveProvider({
      clientId: env.YOUTUBE_CLIENT_ID,
      clientSecret: env.YOUTUBE_CLIENT_SECRET,
      refreshToken: env.YOUTUBE_REFRESH_TOKEN,
      privacy: env.YOUTUBE_PRIVACY,
    });
  // Simulation.
  return new FakeLiveProvider();
}

// Le module lui-même.
@Module({
  // Vignettes.
  imports: [MediaModule],
  // Points d'accès.
  controllers: [PublicLivesController, AdminLivesController],
  // Service et fournisseur.
  providers: [LivesService, { provide: LIVE_PROVIDER, inject: [ENV], useFactory: createProvider }],
  // Utilisé par l'accueil, GraphQL et les tâches planifiées.
  exports: [LivesService],
})
export class LivesModule {}
