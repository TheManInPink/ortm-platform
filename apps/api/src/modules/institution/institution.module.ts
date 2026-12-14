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
  adminCommuniqueQuerySchema,
  adminDocumentQuerySchema,
  communiqueQuerySchema,
  communiqueSchema,
  documentQuerySchema,
  documentSchema,
  idParamSchema,
  slugParamSchema,
  type AdminCommuniqueQuery,
  type AdminDocumentQuery,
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
// Politiques d'accès.
import { Public, RequirePermissions } from '../../common/decorators.js';
// Médias.
import { MediaModule } from '../media/media.module.js';
import { MediaService } from '../media/media.service.js';
// En-tête de téléchargement.
import { attachmentHeader } from '../../infra/storage.service.js';
// Service.
import { InstitutionService } from './institution.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;
// Type du paramètre « slug ».
type SlugParam = z.output<typeof slugParamSchema>;

// Envoie un fichier en téléchargement. En mode S3, l'API répond par une redirection vers une URL
// signée du stockage : le fichier ne passe plus par l'API, qui n'a qu'à vérifier le droit d'accès.
async function download(
  media: MediaService,
  response: Response,
  asset: MediaAsset,
): Promise<StreamableFile | undefined> {
  // Flux local ou adresse signée.
  const target = await media.download(asset);
  // Mode S3 : redirection temporaire, jamais gardée en cache (l'URL expire).
  if (target.redirect !== null) {
    response.set('cache-control', 'no-store');
    response.redirect(302, target.redirect);
    return undefined;
  }
  // Mode local : en-têtes du téléchargement.
  response.set({
    // Toujours téléchargé, jamais exécuté dans la page.
    'content-disposition': attachmentHeader(asset.originalName),
    'x-content-type-options': 'nosniff',
    // Cinq minutes de cache : une correction du document apparaît vite.
    'cache-control': 'public, max-age=300',
  });
  // On envoie le fichier en flux.
  return new StreamableFile(target.stream, { type: asset.mimeType, length: asset.sizeBytes });
}

// Contrôleur institutionnel.
@ApiTags('Communiqués et documents')
@Controller()
export class InstitutionController {
  // NestJS nous fournit les services.
  constructor(
    private readonly institution: InstitutionService,
    private readonly media: MediaService,
  ) {}

  // Communiqués.
  @Public()
  @Get('communiques')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Communiqués par jour, mois et année' })
  communiques(@Query({ schema: communiqueQuerySchema }) query: CommuniqueQuery) {
    // On laisse le service faire le travail.
    return this.institution.communiques(query);
  }

  // Périodes disponibles.
  @Public()
  @Get('communiques/archive')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Années et mois disponibles' })
  archive() {
    // On passe la main au service.
    return this.institution.communiqueArchive();
  }

  // Détail.
  @Public()
  @Get('communiques/:slug')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Lire un communiqué' })
  communique(@Param({ schema: slugParamSchema }) params: SlugParam) {
    // Tout se passe dans le service.
    return this.institution.communique(params.slug);
  }

  // Pièce jointe.
  @Public()
  @Get('communiques/:slug/download')
  @ApiOperation({ summary: 'Télécharger la pièce jointe' })
  async communiqueFile(
    @Param({ schema: slugParamSchema }) params: SlugParam,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile | undefined> {
    // Pièce d'un communiqué publié, envoyée ou signée.
    return download(this.media, response, await this.institution.communiqueFile(params.slug));
  }

  // Liste du back-office, brouillons compris.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Get('admin/communiques')
  @ApiOperation({ summary: 'Lister les communiqués, brouillons compris' })
  adminCommuniques(@Query({ schema: adminCommuniqueQuerySchema }) query: AdminCommuniqueQuery) {
    // Le service s’en occupe.
    return this.institution.adminCommuniques(query);
  }

  // Fiche du back-office.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Get('admin/communiques/:id')
  @ApiOperation({ summary: 'Lire un communiqué, quel que soit son statut' })
  adminCommunique(@Param({ schema: idParamSchema }) params: IdParam) {
    // Le service s’en occupe.
    return this.institution.adminCommunique(params.id);
  }

  // On crée un communiqué.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Post('admin/communiques')
  @ApiOperation({ summary: 'Créer un communiqué' })
  createCommunique(@Body({ schema: communiqueSchema }) body: CommuniqueInput) {
    // Le service s’en occupe.
    return this.institution.saveCommunique(null, body);
  }

  // On modifie un communiqué.
  @RequirePermissions('communique:manage')
  @ApiBearerAuth()
  @Put('admin/communiques/:id')
  @ApiOperation({ summary: 'Modifier un communiqué' })
  updateCommunique(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: communiqueSchema }) body: CommuniqueInput,
  ) {
    // Tout se passe dans le service.
    return this.institution.saveCommunique(params.id, body);
  }

  // Documents.
  @Public()
  @Get('documents')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Documents publiés par type, année, région et filière' })
  documents(@Query({ schema: documentQuerySchema }) query: DocumentQuery) {
    // On passe la main au service.
    return this.institution.documents(query);
  }

  // Téléchargement d'un document.
  @Public()
  @Get('documents/:id/download')
  @ApiOperation({ summary: 'Télécharger un document publié' })
  async documentFile(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile | undefined> {
    // Fichier d'un document publié, envoyé ou signé.
    return download(this.media, response, await this.institution.documentFile(params.id));
  }

  // Liste du back-office, brouillons compris.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Get('admin/documents')
  @ApiOperation({ summary: 'Lister les documents de la Direction, brouillons compris' })
  adminDocuments(@Query({ schema: adminDocumentQuerySchema }) query: AdminDocumentQuery) {
    // Le service s’en occupe.
    return this.institution.adminDocuments(query);
  }

  // Fiche du back-office.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Get('admin/documents/:id')
  @ApiOperation({ summary: 'Lire un document de la Direction, quel que soit son statut' })
  adminDocument(@Param({ schema: idParamSchema }) params: IdParam) {
    // Le service s’en occupe.
    return this.institution.adminDocument(params.id);
  }

  // On crée un document.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Post('admin/documents')
  @ApiOperation({ summary: 'Créer un document' })
  createDocument(@Body({ schema: documentSchema }) body: DocumentInput) {
    // Le service s’en occupe.
    return this.institution.saveDocument(null, body);
  }

  // On modifie un document.
  @RequirePermissions('document:manage')
  @ApiBearerAuth()
  @Put('admin/documents/:id')
  @ApiOperation({ summary: 'Modifier un document' })
  updateDocument(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: documentSchema }) body: DocumentInput,
  ) {
    // On laisse le service faire le travail.
    return this.institution.saveDocument(params.id, body);
  }
}

// Le module lui-même.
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
