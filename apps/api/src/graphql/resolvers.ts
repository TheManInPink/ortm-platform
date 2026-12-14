// Résolveurs GraphQL : ils réutilisent les mêmes services, schémas et gardes que REST.

// Décorateurs GraphQL.
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
// Schémas de validation.
import {
  adminArticleQuerySchema,
  articleQuerySchema,
  articleTransitionSchema,
  communiqueQuerySchema,
  createArticleSchema,
  idSchema,
  liveQuerySchema,
  newscastQuerySchema,
  slugSchema,
  updateArticleSchema,
} from '@ortm/domain';
// Acteur.
import type { AuthenticatedActor } from '../common/actor.js';
// Politiques d'accès.
import { Authenticated, CurrentActor, Public, RequirePermissions } from '../common/decorators.js';
// Validation.
import { validate } from '../common/validation.js';
// Services métier.
import { ArticlesService } from '../modules/articles/articles.service.js';
import { BroadcastService } from '../modules/broadcast/broadcast.service.js';
import { CatalogService } from '../modules/catalog/catalog.service.js';
import { InstitutionService } from '../modules/institution/institution.service.js';
import { LivesService } from '../modules/lives/lives.service.js';
// Types GraphQL.
import {
  AdminArticlePageType,
  AdminArticleType,
  ArticlePageType,
  ArticleType,
  CategoryType,
  ChannelGqlType,
  CommuniquePageType,
  CreateArticleGqlInput,
  EditorialStatusEnum,
  LivePageType,
  LiveType,
  MeType,
  NewscastPageType,
  RegionGqlType,
  sortArg,
  TransitionGqlInput,
  UpdateArticleGqlInput,
} from './types.js';

// Retire les valeurs nulles : GraphQL transmet « null » pour un argument omis explicitement.
const compact = (input: object) =>
  Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null && value !== undefined),
  );

// Consultation publique.
@Resolver()
@Public()
export class PublicResolver {
  // NestJS nous fournit ces services.
  constructor(
    private readonly articles: ArticlesService,
    private readonly broadcast: BroadcastService,
    private readonly catalog: CatalogService,
    private readonly institution: InstitutionService,
    private readonly lives: LivesService,
  ) {}

  // Articles publiés.
  @Query(() => ArticlePageType, { name: 'articles' })
  articleList(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('q', { type: () => String, nullable: true }) q?: string,
    @Args('category', { type: () => String, nullable: true }) category?: string,
    @Args('region', { type: () => String, nullable: true }) region?: string,
    @Args('sort', sortArg(articleQuerySchema)) sort?: string,
  ) {
    // Même validation que REST.
    return this.articles.listPublic(
      validate(articleQuerySchema, compact({ page, pageSize, q, category, region, sort })),
    );
  }

  // Article publié.
  @Query(() => ArticleType, { name: 'article' })
  article(@Args('slug', { type: () => String }) slug: string) {
    // Tout se passe dans le service.
    return this.articles.getPublic(validate(slugSchema, slug));
  }

  // Catégories.
  @Query(() => [CategoryType], { name: 'categories' })
  categories() {
    // On passe la main au service.
    return this.catalog.categories();
  }

  // Régions.
  @Query(() => [RegionGqlType], { name: 'regions' })
  regions() {
    // Tout se passe dans le service.
    return this.catalog.regions();
  }

  // Chaînes.
  @Query(() => [ChannelGqlType], { name: 'channels' })
  channels() {
    // On passe la main au service.
    return this.catalog.channels();
  }

  // Directs en cours.
  @Query(() => [LiveType], { name: 'currentLives' })
  currentLives() {
    // On laisse le service faire le travail.
    return this.lives.current();
  }

  // Replays.
  @Query(() => LivePageType, { name: 'replays' })
  replays(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('sort', sortArg(liveQuerySchema)) sort?: string,
    // Chaîne, comme en REST (GET /replays?channel=...).
    @Args('channel', { type: () => String, nullable: true }) channel?: string,
  ) {
    // On laisse le service faire le travail.
    return this.lives.replays(
      validate(liveQuerySchema, compact({ page, pageSize, sort, channel })),
    );
  }

  // Journaux télévisés.
  @Query(() => NewscastPageType, { name: 'newscasts' })
  newscasts(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('channel', { type: () => String, nullable: true }) channel?: string,
    @Args('slot', { type: () => String, nullable: true }) slot?: string,
    @Args('date', { type: () => String, nullable: true }) date?: string,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('sort', sortArg(newscastQuerySchema)) sort?: string,
  ) {
    // Le service s’en occupe.
    return this.broadcast.newscasts(
      validate(newscastQuerySchema, compact({ page, channel, slot, date, pageSize, sort })),
    );
  }

  // Communiqués.
  @Query(() => CommuniquePageType, { name: 'communiques' })
  communiques(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('year', { type: () => Int, nullable: true }) year?: number,
    @Args('month', { type: () => Int, nullable: true }) month?: number,
    @Args('day', { type: () => Int, nullable: true }) day?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('sort', sortArg(communiqueQuerySchema)) sort?: string,
  ) {
    // On passe la main au service.
    return this.institution.communiques(
      validate(communiqueQuerySchema, compact({ page, year, month, day, pageSize, sort })),
    );
  }
}

// Espace authentifié.
@Resolver()
export class EditorialResolver {
  // NestJS nous fournit le service.
  constructor(private readonly articles: ArticlesService) {}

  // Compte connecté.
  @Authenticated()
  @Query(() => MeType, { name: 'me' })
  me(@CurrentActor() actor: AuthenticatedActor) {
    // L'ensemble est converti en liste.
    return { ...actor, permissions: [...actor.permissions].sort() };
  }

  // Articles visibles par l'utilisateur.
  @Authenticated()
  @Query(() => AdminArticlePageType, { name: 'adminArticles' })
  adminArticles(
    @CurrentActor() actor: AuthenticatedActor,
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('status', { type: () => EditorialStatusEnum, nullable: true })
    status?: keyof typeof EditorialStatusEnum,
  ) {
    // Le service s’en occupe.
    return this.articles.listAdmin(
      actor,
      validate(adminArticleQuerySchema, compact({ page, status })),
    );
  }

  // Article vu du back-office.
  @Authenticated()
  @Query(() => AdminArticleType, { name: 'adminArticle' })
  adminArticle(
    @CurrentActor() actor: AuthenticatedActor,
    @Args('id', { type: () => ID }) id: string,
  ) {
    // Le service s’en occupe.
    return this.articles.getAdmin(actor, validate(idSchema, id));
  }

  // On crée un brouillon.
  @RequirePermissions('article:create')
  @Mutation(() => AdminArticleType)
  createArticle(
    @CurrentActor() actor: AuthenticatedActor,
    @Args('input', { type: () => CreateArticleGqlInput }) input: CreateArticleGqlInput,
  ) {
    // Même validation que REST.
    return this.articles.create(actor, validate(createArticleSchema, compact(input)));
  }

  // On modifie.
  @Authenticated()
  @Mutation(() => AdminArticleType)
  updateArticle(
    @CurrentActor() actor: AuthenticatedActor,
    @Args('id', { type: () => ID }) id: string,
    @Args('input', { type: () => UpdateArticleGqlInput }) input: UpdateArticleGqlInput,
  ) {
    // Même validation que REST.
    return this.articles.update(
      actor,
      validate(idSchema, id),
      validate(updateArticleSchema, compact(input)),
    );
  }

  // Action éditoriale.
  @Authenticated()
  @Mutation(() => AdminArticleType)
  transitionArticle(
    @CurrentActor() actor: AuthenticatedActor,
    @Args('id', { type: () => ID }) id: string,
    @Args('input', { type: () => TransitionGqlInput }) input: TransitionGqlInput,
  ) {
    // Même validation que REST.
    return this.articles.transition(
      actor,
      validate(idSchema, id),
      validate(articleTransitionSchema, compact(input)),
    );
  }
}
