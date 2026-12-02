// Module des médias.

// Outils NestJS.
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  Post,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
// Réception de fichiers.
import { FileInterceptor } from '@nestjs/platform-express';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
// Limitation de débit.
import { SkipThrottle, Throttle } from '@nestjs/throttler';
// Schémas.
import { idParamSchema, mediaMetaSchema } from '@ortm/domain';
// Type de réponse.
import type { Response } from 'express';
// Type déduit.
import type { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import {
  Authenticated,
  CurrentActor,
  Public,
  RequirePermissions,
} from '../../common/decorators.js';
// Service.
import { MAX_UPLOAD_BYTES, MediaService } from './media.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;

// Contrôleur des médias.
@ApiTags('Médias')
@Controller()
export class MediaController {
  // NestJS nous fournit le service.
  constructor(private readonly media: MediaService) {}

  // Contenu d'un média public.
  @Public()
  @SkipThrottle()
  @Get('media/:id/content')
  @ApiOperation({ summary: 'Lire un média public' })
  async content(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    // Ouverture.
    const { asset, stream } = await this.media.openPublic(params.id);
    // En-têtes de diffusion.
    response.set({
      // Le contenu d'un identifiant ne change jamais, mais il peut être supprimé.
      'cache-control': 'public, max-age=86400',
      etag: `"${asset.sha256}"`,
      // Le navigateur ne doit pas deviner un autre type.
      'x-content-type-options': 'nosniff',
      // Aucun script ne peut s'exécuter depuis un média.
      'content-security-policy': "default-src 'none'; sandbox",
      // Le site, hébergé sur un autre domaine, peut afficher le média.
      'cross-origin-resource-policy': 'cross-origin',
    });
    // Flux typé.
    return new StreamableFile(stream, { type: asset.mimeType, length: asset.sizeBytes });
  }

  // Téléversement.
  @RequirePermissions('media:create')
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('admin/media')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Téléverser une image, un son, un PDF ou un tableur' })
  // Réception en mémoire, bornée à un fichier.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 2048 },
    }),
  )
  upload(
    @CurrentActor() actor: AuthenticatedActor,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body({ schema: mediaMetaSchema }) meta: z.output<typeof mediaMetaSchema>,
  ) {
    // On laisse le service faire le travail.
    return this.media.upload(actor, file, meta);
  }

  // Suppression logique.
  @Authenticated()
  @ApiBearerAuth()
  @Delete('admin/media/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Supprimer logiquement un média' })
  async remove(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ): Promise<void> {
    // Le service s’en occupe.
    await this.media.remove(actor, params.id);
  }
}

// Le module lui-même.
@Module({
  // Points d'accès.
  controllers: [MediaController],
  // Service.
  providers: [MediaService],
  // Utilisé par tous les modules de contenu.
  exports: [MediaService],
})
export class MediaModule {}
