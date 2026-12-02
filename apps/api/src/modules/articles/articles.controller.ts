// Points d'accès REST des articles.

// Outils NestJS.
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
// Schémas.
import {
  adminArticleQuerySchema,
  articleQuerySchema,
  articleTransitionSchema,
  createArticleSchema,
  featureArticleSchema,
  idParamSchema,
  slugParamSchema,
  updateArticleSchema,
  type AdminArticleQuery,
  type ArticleQuery,
  type ArticleTransitionInput,
  type CreateArticleInput,
  type FeatureArticleInput,
  type UpdateArticleInput,
} from '@ortm/domain';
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
// Idempotence.
import { Idempotent } from '../../common/idempotency.interceptor.js';
// Service.
import { ArticlesService } from './articles.service.js';

// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;

// Consultation publique.
@ApiTags('Actualités (public)')
@Public()
@Controller('articles')
export class PublicArticlesController {
  // Service injecté par NestJS.
  constructor(private readonly articles: ArticlesService) {}

  // Liste.
  @Get()
  @Header('cache-control', 'public, max-age=30')
  @ApiOperation({ summary: 'Rechercher des articles publiés' })
  list(@Query({ schema: articleQuerySchema }) query: ArticleQuery) {
    // Le service s’en occupe.
    return this.articles.listPublic(query);
  }

  // Détail.
  @Get(':slug')
  @Header('cache-control', 'public, max-age=30')
  @ApiOperation({ summary: 'Lire un article publié' })
  get(@Param({ schema: slugParamSchema }) params: z.output<typeof slugParamSchema>) {
    // Tout se passe dans le service.
    return this.articles.getPublic(params.slug);
  }
}

// Back-office : le service contrôle chaque ressource.
@ApiTags('Administration — articles')
@ApiBearerAuth()
@Controller('admin/articles')
export class AdminArticlesController {
  // Service injecté par NestJS.
  constructor(private readonly articles: ArticlesService) {}

  // Liste.
  @Authenticated()
  @Get()
  @ApiOperation({ summary: 'Lister les articles visibles par l’utilisateur' })
  list(
    @CurrentActor() actor: AuthenticatedActor,
    @Query({ schema: adminArticleQuerySchema }) query: AdminArticleQuery,
  ) {
    // Tout se passe dans le service.
    return this.articles.listAdmin(actor, query);
  }

  // Création.
  @RequirePermissions('article:create')
  @Idempotent()
  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Créer un brouillon' })
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: createArticleSchema }) body: CreateArticleInput,
  ) {
    // Tout se passe dans le service.
    return this.articles.create(actor, body);
  }

  // Détail et aperçu.
  @Authenticated()
  @Get(':id')
  @ApiOperation({ summary: 'Consulter un article' })
  get(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // Le service s’en occupe.
    return this.articles.getAdmin(actor, params.id);
  }

  // Versions.
  @Authenticated()
  @Get(':id/revisions')
  @ApiOperation({ summary: 'Historique des versions' })
  revisions(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // Le service s’en occupe.
    return this.articles.revisions(actor, params.id);
  }

  // On modifie.
  @Authenticated()
  @Patch(':id')
  @ApiOperation({ summary: 'Modifier un article (verrouillage optimiste, 409 si conflit)' })
  update(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: updateArticleSchema }) body: UpdateArticleInput,
  ) {
    // On laisse le service faire le travail.
    return this.articles.update(actor, params.id, body);
  }

  // Changement de statut.
  @Authenticated()
  @Idempotent()
  @Post(':id/transitions')
  @HttpCode(200)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Soumettre, approuver, publier, planifier, archiver…' })
  transition(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: articleTransitionSchema }) body: ArticleTransitionInput,
  ) {
    // On passe la main au service.
    return this.articles.transition(actor, params.id, body);
  }

  // Mise à la une.
  @RequirePermissions('article:feature')
  @Put(':id/feature')
  @ApiOperation({ summary: 'Mettre à la une ou retirer' })
  feature(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: featureArticleSchema }) body: FeatureArticleInput,
  ) {
    // Tout se passe dans le service.
    return this.articles.feature(actor, params.id, body);
  }

  // Suppression logique.
  @RequirePermissions('article:delete')
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Supprimer logiquement un article' })
  async remove(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ): Promise<void> {
    // On passe la main au service.
    await this.articles.remove(actor, params.id);
  }
}
