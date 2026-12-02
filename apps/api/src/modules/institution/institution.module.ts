// Module institutionnel : communiqués et documents.

// Outils NestJS.
import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Param,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  communiqueQuerySchema,
  communiqueSchema,
  documentQuerySchema,
  documentSchema,
  idParamSchema,
  slugParamSchema,
  type CommuniqueInput,
  type CommuniqueQuery,
  type DocumentInput,
  type DocumentQuery,
} from '@ortm/domain';
// Type de média.
import type { MediaAsset } from '@ortm/database';
// Type de réponse.
import type { Response } from 'express';
// Type déduit.
import type { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import { CurrentActor, Public, RequirePermissions } from '../../common/decorators.js';
// Médias.
import { MediaModule } from '../media/media.module.js';
// Service.
import { InstitutionService } from './institution.service.js';

// Type du paramètre « id ».
type IdParam = z.output<typeof idParamSchema>;
// Type du paramètre « slug ».
type SlugParam = z.output<typeof slugParamSchema>;

// Prépare les en-têtes d'un téléchargement.
function download(response: Response, asset: MediaAsset, sensitive: boolean): void {
  // Nom simplifié pour les anciens navigateurs.
  const ascii = asset.originalName.replace(/[^\w.-]+/g, '_');
  // En-têtes.
  response.set({
    // Toujours téléchargé, jamais exécuté dans la page.
    'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(asset.originalName)}`,
    'x-content-type-options': 'nosniff',
    // Un document sensible n'est ni mis en cache partagé ni indexé.
    'cache-control': sensitive ? 'private, no-store' : 'public, max-age=300',
    ...(sensitive ? { 'x-robots-tag': 'noindex, nofollow, noarchive' } : {}),
  });
}

// Contrôleur institutionnel.
@ApiTags('Communiqués et documents')
@Controller()
export class InstitutionController {
  // Dépendance injectée.
  constructor(private readonly institution: InstitutionService) {}

  // Communiqués.
  @Public()
  @Get('communiques')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Communiqués par jour, mois et année' })
  communiques(@Query({ schema: communiqueQuerySchema }) query: CommuniqueQuery) {
    // Délégation.
    return this.institution.communiques(query);
  }

  // Périodes disponibles.
  @Public()
  @Get('communiques/archive')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Années et mois disponibles' })
  archive() {
    // Délégation.
    return this.institution.communiqueArchive();
  }

  // Détail.
  @Public()
  @Get('communiques/:slug')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Lire un communiqué' })
  communique(@Param({ schema: slugParamSchema }) params: SlugParam) {
    // Délégation.
    return this.institution.communique(params.slug);
  }

  // Pièce jointe.
  @Public()
  @Get('communiques/:slug/download')
  @ApiOperation({ summary: 'Télécharger la pièce jointe' })
  async communiqueFile(
    @Param({ schema: slugParamSchema }) params: SlugParam,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    // Ouverture contrôlée.
    const { asset, stream } = await this.institution.communiqueFile(params.slug);
    // En-têtes.
    download(response, asset, false);
    // Flux.
    return new StreamableFile(stream, { type: asset.mimeType, length: asset.sizeBytes });
  }

  // Création d'un communiqué.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Post('admin/communiques')
  @ApiOperation({ summary: 'Créer un communiqué' })
  createCommunique(@Body({ schema: communiqueSchema }) body: CommuniqueInput) {
    // Délégation.
    return this.institution.saveCommunique(null, body);
  }

  // Modification d'un communiqué.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Put('admin/communiques/:id')
  @ApiOperation({ summary: 'Modifier un communiqué' })
  updateCommunique(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: communiqueSchema }) body: CommuniqueInput,
  ) {
    // Délégation.
    return this.institution.saveCommunique(params.id, body);
  }

  // Documents.
  @Public()
  @Get('documents')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Documents publiés par type, année, région et filière' })
  documents(@Query({ schema: documentQuerySchema }) query: DocumentQuery) {
    // Délégation.
    return this.institution.documents(query);
  }

  // Téléchargement d'un document.
  @Public()
  @Get('documents/:id/download')
  @ApiOperation({ summary: 'Télécharger un document publié' })
  async documentFile(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    // Ouverture contrôlée.
    const { asset, stream, sensitive } = await this.institution.documentFile(params.id);
    // En-têtes.
    download(response, asset, sensitive);
    // Flux.
    return new StreamableFile(stream, { type: asset.mimeType, length: asset.sizeBytes });
  }

  // Création d'un document.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Post('admin/documents')
  @ApiOperation({ summary: 'Créer un document' })
  createDocument(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: documentSchema }) body: DocumentInput,
  ) {
    // Délégation.
    return this.institution.saveDocument(actor, null, body);
  }

  // Modification d'un document.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Put('admin/documents/:id')
  @ApiOperation({ summary: 'Modifier un document' })
  updateDocument(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: documentSchema }) body: DocumentInput,
  ) {
    // Délégation.
    return this.institution.saveDocument(actor, params.id, body);
  }
}

// Déclaration du module.
@Module({
  // Pièces jointes.
  imports: [MediaModule],
  // Points d'accès.
  controllers: [InstitutionController],
  // Service.
  providers: [InstitutionService],
  // Utilisé par l'accueil et GraphQL.
  exports: [InstitutionService],
})
export class InstitutionModule {}
