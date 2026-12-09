// Module des paramètres du site.

// Outils NestJS.
import { Body, Controller, Get, Header, Module, Patch } from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schéma.
import { settingsUpdateSchema, type SettingsUpdate } from '@ortm/domain';
// Politiques d'accès.
import { Public, RequirePermissions } from '../../common/decorators.js';
// Service.
import { SettingsService } from './settings.service.js';

// Contrôleur des paramètres.
@ApiTags('Paramètres')
@Controller()
export class SettingsController {
  // Dépendance injectée.
  constructor(private readonly settings: SettingsService) {}

  // Paramètres publics (logo, coordonnées, réseaux).
  @Public()
  @Get('settings')
  @Header('cache-control', 'public, max-age=60')
  @ApiOperation({ summary: 'Paramètres publics du site' })
  publicSettings() {
    // Délégation.
    return this.settings.publicSettings();
  }

  // Tous les paramètres.
  @RequirePermissions('settings:manage')
  @ApiBearerAuth()
  @Get('admin/settings')
  @ApiOperation({ summary: 'Tous les paramètres' })
  all() {
    // Délégation.
    return this.settings.all();
  }

  // Modification.
  @RequirePermissions('settings:manage')
  @ApiBearerAuth()
  @Patch('admin/settings')
  @ApiOperation({ summary: 'Modifier des paramètres' })
  update(@Body({ schema: settingsUpdateSchema }) body: SettingsUpdate) {
    // Délégation.
    return this.settings.update(body);
  }
}

// Déclaration du module.
@Module({
  // Points d'accès.
  controllers: [SettingsController],
  // Service.
  providers: [SettingsService],
  // Utilisé par la rédaction et la page d'accueil.
  exports: [SettingsService],
})
export class SettingsModule {}
