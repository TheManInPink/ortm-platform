// Module de la lettre d'information : numéros envoyés par la file de tâches et leur suivi.
// L'inscription, la confirmation et la désinscription restent dans le module du site.

// Outils NestJS.
import { Body, Controller, Get, HttpCode, Module, Param, Post, Query } from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  idParamSchema,
  newsletterIssueSchema,
  paginationSchema,
  type NewsletterIssueInput,
  type Pagination,
} from '@ortm/domain';
// Type déduit.
import type { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import { CurrentActor, RequirePermissions } from '../../common/decorators.js';
// Service.
import { NewsletterService } from './newsletter.service.js';

// Contrôleur d'administration de la lettre.
@ApiTags('Administration — lettre d’information')
@ApiBearerAuth()
@RequirePermissions('newsletter:manage')
@Controller('admin/newsletter')
export class NewsletterController {
  // NestJS nous fournit le service.
  constructor(private readonly newsletter: NewsletterService) {}

  // Nombre d'abonnés confirmés : ceux qui recevraient un numéro envoyé maintenant.
  @Get('audience')
  @ApiOperation({ summary: 'Compter les abonnés qui recevraient un numéro' })
  audience() {
    // Le service s'en occupe.
    return this.newsletter.audience();
  }

  // Liste des numéros avec leur avancement.
  @Get('issues')
  @ApiOperation({ summary: 'Lister les numéros envoyés, avec leur avancement' })
  issues(@Query({ schema: paginationSchema }) query: Pagination) {
    // Le service s'en occupe.
    return this.newsletter.issues(query);
  }

  // Un numéro.
  @Get('issues/:id')
  @ApiOperation({ summary: 'Lire un numéro et son avancement' })
  issue(@Param({ schema: idParamSchema }) params: z.output<typeof idParamSchema>) {
    // Le service s'en occupe.
    return this.newsletter.issue(params.id);
  }

  // Nouveau numéro : il part tout de suite dans la file (réponse 202, l'envoi suit).
  @Post('issues')
  @HttpCode(202)
  @ApiOperation({ summary: 'Envoyer un numéro à tous les abonnés confirmés' })
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: newsletterIssueSchema }) body: NewsletterIssueInput,
  ) {
    // Le service enregistre le numéro et sa tâche de préparation.
    return this.newsletter.create(actor, body);
  }
}

// Le module lui-même.
@Module({
  // Points d'accès.
  controllers: [NewsletterController],
  // Service (il déclare aussi ses deux files au démarrage).
  providers: [NewsletterService],
})
export class NewsletterModule {}
