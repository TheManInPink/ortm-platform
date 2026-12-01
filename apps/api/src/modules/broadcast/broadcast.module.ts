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

// Type du paramètre « id ».
type IdParam = z.output<typeof idParamSchema>;
// Paramètres d'un épisode.
const episodeParamSchema = z.object({ id: idSchema, episodeId: idSchema });

// Contrôleur audiovisuel.
@ApiTags('Journaux et émissions')
@Controller()
export class BroadcastController {
  // Dépendance injectée.
  constructor(private readonly broadcast: BroadcastService) {}

  // Créneaux.
  @Public()
  @Get('newscast-slots')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Créneaux des journaux télévisés' })
  slots() {
    // Délégation.
    return this.broadcast.slots();
  }

  // Journaux.
  @Public()
  @Get('newscasts')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Journaux par chaîne, créneau et date' })
  newscasts(@Query({ schema: newscastQuerySchema }) query: NewscastQuery) {
    // Délégation.
    return this.broadcast.newscasts(query);
  }

  // Création d'un journal.
  @RequirePermissions('newscast:manage')
  @ApiBearerAuth()
  @Post('admin/newscasts')
  @ApiOperation({ summary: 'Créer une édition de journal' })
  createNewscast(@Body({ schema: newscastSchema }) body: NewscastInput) {
    // Délégation.
    return this.broadcast.saveNewscast(null, body);
  }

  // Modification d'un journal.
  @RequirePermissions('newscast:manage')
  @ApiBearerAuth()
  @Put('admin/newscasts/:id')
  @ApiOperation({ summary: 'Modifier une édition de journal' })
  updateNewscast(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: newscastSchema }) body: NewscastInput,
  ) {
    // Délégation.
    return this.broadcast.saveNewscast(params.id, body);
  }

  // Émissions.
  @Public()
  @Get('programs')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Émissions par chaîne, région ou sport' })
  programs(@Query({ schema: programQuerySchema }) query: ProgramQuery) {
    // Délégation.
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
    // Délégation.
    return this.broadcast.program(params.slug, query);
  }

  // Création d'une émission.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Post('admin/programs')
  @ApiOperation({ summary: 'Créer une émission' })
  createProgram(@Body({ schema: programSchema }) body: ProgramInput) {
    // Délégation.
    return this.broadcast.saveProgram(null, body);
  }

  // Modification d'une émission.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Put('admin/programs/:id')
  @ApiOperation({ summary: 'Modifier une émission' })
  updateProgram(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: programSchema }) body: ProgramInput,
  ) {
    // Délégation.
    return this.broadcast.saveProgram(params.id, body);
  }

  // Création d'un épisode.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Post('admin/programs/:id/episodes')
  @ApiOperation({ summary: 'Ajouter un épisode' })
  createEpisode(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: episodeSchema }) body: EpisodeInput,
  ) {
    // Délégation.
    return this.broadcast.saveEpisode(params.id, null, body);
  }

  // Modification d'un épisode.
  @RequirePermissions('program:manage')
  @ApiBearerAuth()
  @Put('admin/programs/:id/episodes/:episodeId')
  @ApiOperation({ summary: 'Modifier un épisode' })
  updateEpisode(
    @Param({ schema: episodeParamSchema }) params: z.output<typeof episodeParamSchema>,
    @Body({ schema: episodeSchema }) body: EpisodeInput,
  ) {
    // Délégation.
    return this.broadcast.saveEpisode(params.id, params.episodeId, body);
  }
}

// Déclaration du module.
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
