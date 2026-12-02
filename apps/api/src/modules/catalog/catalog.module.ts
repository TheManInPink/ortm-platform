// Module des référentiels.

// Outils NestJS.
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  categorySchema,
  channelUpdateSchema,
  idParamSchema,
  regionSchema,
  slugParamSchema,
} from '@ortm/domain';
// Type déduit.
import type { z } from 'zod';
// Politiques d'accès.
import { Public, RequirePermissions } from '../../common/decorators.js';
// Médias.
import { MediaModule } from '../media/media.module.js';
// Service.
import { CatalogService } from './catalog.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;

// Contrôleur des référentiels.
@ApiTags('Référentiels')
@Controller()
export class CatalogController {
  // NestJS nous fournit le service.
  constructor(private readonly catalog: CatalogService) {}

  // Catégories.
  @Public()
  @Get('categories')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Catégories (tags)' })
  categories() {
    // On laisse le service faire le travail.
    return this.catalog.categories();
  }

  // On crée une catégorie.
  @RequirePermissions('taxonomy:manage')
  @ApiBearerAuth()
  @Post('admin/categories')
  @ApiOperation({ summary: 'Créer une catégorie' })
  createCategory(@Body({ schema: categorySchema }) body: z.output<typeof categorySchema>) {
    // On passe la main au service.
    return this.catalog.createCategory(body);
  }

  // On modifie une catégorie.
  @RequirePermissions('taxonomy:manage')
  @ApiBearerAuth()
  @Put('admin/categories/:id')
  @ApiOperation({ summary: 'Modifier une catégorie' })
  updateCategory(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: categorySchema }) body: z.output<typeof categorySchema>,
  ) {
    // On passe la main au service.
    return this.catalog.updateCategory(params.id, body);
  }

  // On supprime une catégorie.
  @RequirePermissions('taxonomy:manage')
  @ApiBearerAuth()
  @Delete('admin/categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Supprimer une catégorie inutilisée' })
  async removeCategory(@Param({ schema: idParamSchema }) params: IdParam): Promise<void> {
    // Le service s’en occupe.
    await this.catalog.removeCategory(params.id);
  }

  // Régions.
  @Public()
  @Get('regions')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Régions et district de Bamako' })
  regions() {
    // Tout se passe dans le service.
    return this.catalog.regions();
  }

  // On crée une région.
  @RequirePermissions('taxonomy:manage')
  @ApiBearerAuth()
  @Post('admin/regions')
  @ApiOperation({ summary: 'Créer une région' })
  createRegion(@Body({ schema: regionSchema }) body: z.output<typeof regionSchema>) {
    // On laisse le service faire le travail.
    return this.catalog.createRegion(body);
  }

  // On modifie une région.
  @RequirePermissions('taxonomy:manage')
  @ApiBearerAuth()
  @Put('admin/regions/:id')
  @ApiOperation({ summary: 'Modifier une région' })
  updateRegion(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: regionSchema }) body: z.output<typeof regionSchema>,
  ) {
    // On laisse le service faire le travail.
    return this.catalog.updateRegion(params.id, body);
  }

  // Chaînes.
  @Public()
  @Get('channels')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Chaînes de télévision et de radio' })
  channels() {
    // Le service s’en occupe.
    return this.catalog.channels();
  }

  // Détail d'une chaîne.
  @Public()
  @Get('channels/:slug')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Chaîne, créneaux et émissions' })
  channel(@Param({ schema: slugParamSchema }) params: z.output<typeof slugParamSchema>) {
    // On passe la main au service.
    return this.catalog.channel(params.slug);
  }

  // On modifie une chaîne.
  @RequirePermissions('channel:manage')
  @ApiBearerAuth()
  @Patch('admin/channels/:id')
  @ApiOperation({ summary: 'Modifier une chaîne (logo, flux…)' })
  updateChannel(
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: channelUpdateSchema }) body: z.output<typeof channelUpdateSchema>,
  ) {
    // Tout se passe dans le service.
    return this.catalog.updateChannel(params.id, body);
  }
}

// On déclare le module.
@Module({
  // Logos.
  imports: [MediaModule],
  // Points d'accès.
  controllers: [CatalogController],
  // Service.
  providers: [CatalogService],
  // Utilisé par l'accueil et GraphQL.
  exports: [CatalogService],
})
export class CatalogModule {}
