// Module audiovisuel : journaux télévisés, émissions et épisodes.

// Outils NestJS.
import { Body, Controller, Get, Header, Module, Param, Post, Put, Query } from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  episodeSchema,
  idParamSchema,
  idSchema,
  newscastQuerySchema,
  newscastSchema,
  paginationSchema,
  programQuerySchema,
  programSchema,
  slugParamSchema,
  type EpisodeInput,
  type NewscastInput,
  type NewscastQuery,
  type Pagination,
  type ProgramInput,
  type ProgramQuery,
} from '@ortm/domain';
// Validation.
import { z } from 'zod';
// Politiques d'accès.
import { Public, RequirePermissions } from '../../common/decorators.js';
// Médias.
import { MediaModule } from '../media/media.module.js';
// Service.
import { BroadcastService } from './broadcast.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;
// Paramètres d'un épisode.
const episodeParamSchema = z.object({ id: idSchema, episodeId: idSchema });

// Contrôleur audiovisuel.
@ApiTags('Journaux et émissions')
@Controller()
export class BroadcastController {
  // NestJS nous fournit le service.
  constructor(private readonly broadcast: BroadcastService) {}

  // Créneaux.
  @Public()
  @Get('newscast-slots')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Créneaux des journaux télévisés' })
  slots() {
    // On passe la main au service.
    return this.broadcast.slots();
  }

  // Journaux.
  @Public()
  @Get('newscasts')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Journaux par chaîne, créneau et date' })
  newscasts(@Query({ schema: newscastQuerySchema }) query: NewscastQuery) {
    // Le service s’en occupe.
    return this.broadcast.newscasts(query);
  }

  // On crée un journal.
  @RequirePermissions('newscast:manage')
  @ApiBearerAuth()
  @Post('admin/newscasts')
  @ApiOperation({ summary: 'Créer une édition de journal' })
  createNewscast(@Body({ schema: newscastSchema }) body: NewscastInput) {
    // Le service s’en occupe.
    return this.broadcast.saveNewscast(null, body);
  }

  // On modifie un journal.
  @RequirePermissions('newscast:manage')
  @ApiBearerAuth()
  @Put('admin/newscasts/:id')
  @ApiOperation({ summary: 'Modifier une édition de journal' })
  updateNewscast(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: newscastSchema }) body: NewscastInput,
  ) {
    // Le service s’en occupe.
    return this.broadcast.saveNewscast(params.id, body);
  }

  // Émissions.
  @Public()
  @Get('programs')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Émissions par chaîne, région ou sport' })
  programs(@Query({ schema: programQuerySchema }) query: ProgramQuery) {
    // Le service s’en occupe.
    return this.broadcast.programs(query);
  }

  // Détail d'une émission.
  @Public()
  @Get('programs/:slug')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Émission et épisodes' })
  program(
    @Param({ schema: slugParamSchema }) params: z.output<typeof slugParamSchema>,
    @Query({ schema: paginationSchema }) query: Pagination,
  ) {
    // On passe la main au service.
    return this.broadcast.program(params.slug, query);
  }

  // On crée une émission.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Post('admin/programs')
  @ApiOperation({ summary: 'Créer une émission' })
  createProgram(@Body({ schema: programSchema }) body: ProgramInput) {
    // On laisse le service faire le travail.
    return this.broadcast.saveProgram(null, body);
  }

  // On modifie une émission.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Put('admin/programs/:id')
  @ApiOperation({ summary: 'Modifier une émission' })
  updateProgram(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: programSchema }) body: ProgramInput,
  ) {
    // On passe la main au service.
    return this.broadcast.saveProgram(params.id, body);
  }

  // On crée un épisode.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Post('admin/programs/:id/episodes')
  @ApiOperation({ summary: 'Ajouter un épisode' })
  createEpisode(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: episodeSchema }) body: EpisodeInput,
  ) {
    // Le service s’en occupe.
    return this.broadcast.saveEpisode(params.id, null, body);
  }

  // On modifie un épisode.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Put('admin/programs/:id/episodes/:episodeId')
  @ApiOperation({ summary: 'Modifier un épisode' })
  updateEpisode(
    @Param({ schema: episodeParamSchema }) params: z.output<typeof episodeParamSchema>,
    @Body({ schema: episodeSchema }) body: EpisodeInput,
  ) {
    // Tout se passe dans le service.
    return this.broadcast.saveEpisode(params.id, params.episodeId, body);
  }
}

// On déclare le module.
@Module({
  // Vignettes et sons.
  imports: [MediaModule],
  // Points d'accès.
  controllers: [BroadcastController],
  // Service.
  providers: [BroadcastService],
  // Utilisé par l'accueil et GraphQL.
  exports: [BroadcastService],
})
export class BroadcastModule {}
