// Module du site : accueil, lettre d'information, redirections, audit et santé.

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
  Post,
  Put,
  Query,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Limitation de débit.
import { SkipThrottle, Throttle } from '@nestjs/throttler';
// Schémas.
import {
  auditQuerySchema,
  idParamSchema,
  newsletterSubscribeSchema,
  newsletterTokenSchema,
  paginationSchema,
  redirectResolveSchema,
  redirectSchema,
  type AuditQuery,
  type Pagination,
} from '@ortm/domain';
// Type déduit.
import type { z } from 'zod';
// Politiques d'accès.
import { Public, RequirePermissions } from '../../common/decorators.js';
// Erreur.
import { AppError } from '../../common/errors.js';
// Accès à la base.
import { PrismaService } from '../../infra/prisma.service.js';
// Modules utilisés.
import { ArticlesModule } from '../articles/articles.module.js';
import { BroadcastModule } from '../broadcast/broadcast.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InstitutionModule } from '../institution/institution.module.js';
import { LivesModule } from '../lives/lives.module.js';
import { SettingsModule } from '../settings/settings.module.js';
// Service.
import { SiteService } from './site.service.js';

// Accueil et lettre d'information.
@ApiTags('Site (public)')
@Public()
@Controller()
export class PublicSiteController {
  // Dépendance injectée.
  constructor(private readonly site: SiteService) {}

  // Accueil.
  @Get('home')
  @Header('cache-control', 'public, max-age=20, stale-while-revalidate=60')
  @ApiOperation({ summary: 'Données agrégées de la page d’accueil' })
  home() {
    // Délégation.
    return this.site.home();
  }

  // Inscription.
  @Post('newsletter/subscribe')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'S’inscrire à la lettre d’information' })
  async subscribe(
    @Body({ schema: newsletterSubscribeSchema })
    body: z.output<typeof newsletterSubscribeSchema>,
  ) {
    // Délégation.
    await this.site.subscribe(body);
    // Réponse identique dans tous les cas.
    return { message: 'Un courriel de confirmation vient de vous être envoyé.' };
  }

  // Confirmation.
  @Post('newsletter/confirm')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Confirmer une inscription' })
  async confirm(
    @Body({ schema: newsletterTokenSchema }) body: z.output<typeof newsletterTokenSchema>,
  ): Promise<void> {
    // Délégation.
    await this.site.confirm(body.token);
  }

  // Désinscription.
  @Post('newsletter/unsubscribe')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Se désinscrire' })
  async unsubscribe(
    @Body({ schema: newsletterTokenSchema }) body: z.output<typeof newsletterTokenSchema>,
  ): Promise<void> {
    // Délégation.
    await this.site.unsubscribe(body.token);
  }

  // Résolution d'une ancienne adresse.
  @Get('redirects/resolve')
  @Header('cache-control', 'public, max-age=300')
  @ApiOperation({ summary: 'Résoudre une ancienne adresse' })
  resolve(@Query({ schema: redirectResolveSchema }) query: z.output<typeof redirectResolveSchema>) {
    // Délégation.
    return this.site.resolveRedirect(query.path);
  }
}

// Administration du site.
@ApiTags('Administration — site')
@ApiBearerAuth()
@Controller('admin')
export class AdminSiteController {
  // Dépendance injectée.
  constructor(private readonly site: SiteService) {}

  // Abonnés.
  @RequirePermissions('newsletter:manage')
  @Get('newsletter/subscribers')
  @ApiOperation({ summary: 'Lister les abonnés' })
  subscribers(@Query({ schema: paginationSchema }) query: Pagination) {
    // Délégation.
    return this.site.subscribers(query);
  }

  // Redirections.
  @RequirePermissions('redirect:manage')
  @Get('redirects')
  @ApiOperation({ summary: 'Lister les redirections' })
  redirects(@Query({ schema: paginationSchema }) query: Pagination) {
    // Délégation.
    return this.site.redirects(query);
  }

  // Enregistrement d'une redirection.
  @RequirePermissions('redirect:manage')
  @Put('redirects')
  @ApiOperation({ summary: 'Créer ou modifier une redirection interne' })
  saveRedirect(@Body({ schema: redirectSchema }) body: z.output<typeof redirectSchema>) {
    // Délégation.
    return this.site.saveRedirect(body);
  }

  // Suppression d'une redirection.
  @RequirePermissions('redirect:manage')
  @Delete('redirects/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Supprimer une redirection' })
  async removeRedirect(
    @Param({ schema: idParamSchema }) params: z.output<typeof idParamSchema>,
  ): Promise<void> {
    // Délégation.
    await this.site.removeRedirect(params.id);
  }

  // Audit.
  @RequirePermissions('audit:read')
  @Get('audit-logs')
  @ApiOperation({ summary: 'Consulter le journal d’audit' })
  auditLogs(@Query({ schema: auditQuerySchema }) query: AuditQuery) {
    // Délégation.
    return this.site.auditLogs(query);
  }
}

// Sondes de santé.
@ApiTags('Santé')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  // Dépendance injectée.
  constructor(private readonly prisma: PrismaService) {}

  // Le processus répond.
  @Get('live')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Le processus est vivant' })
  live() {
    // Réponse minimale.
    return { status: 'ok' };
  }

  // Le service peut traiter des requêtes.
  @Get('ready')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'La base de données répond' })
  async ready() {
    // Requête triviale.
    await this.prisma.client.$queryRaw`SELECT 1`.catch(() => {
      // Base indisponible : l'hébergeur ne doit pas envoyer de trafic.
      throw new AppError(503, 'INDISPONIBLE', 'Base de données indisponible');
    });
    // Prêt.
    return { status: 'ok' };
  }
}

// Déclaration du module.
@Module({
  // Contenus agrégés.
  imports: [
    ArticlesModule,
    BroadcastModule,
    CatalogModule,
    InstitutionModule,
    LivesModule,
    SettingsModule,
  ],
  // Points d'accès.
  controllers: [PublicSiteController, AdminSiteController, HealthController],
  // Service.
  providers: [SiteService],
})
export class SiteModule {}
