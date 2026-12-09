// Requêtes GraphQL dont le site public a besoin : accueil, réglages, émissions, documents...
// Comme pour le reste de l'API, on ne fait qu'appeler les services existants.

// Décorateurs GraphQL.
import {
  Args,
  Field,
  GraphQLISODateTime,
  ID,
  Int,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
// Schémas de validation partagés avec REST.
import {
  documentQuerySchema,
  liveQuerySchema,
  paginationSchema,
  programQuerySchema,
  slugSchema,
} from '@ortm/domain';
// Tout ce fichier est public.
import { Public } from '../common/decorators.js';
// Même validation que REST.
import { validate } from '../common/validation.js';
// Services réutilisés.
import { BroadcastService } from '../modules/broadcast/broadcast.service.js';
import { InstitutionService } from '../modules/institution/institution.service.js';
import { LivesService } from '../modules/lives/lives.service.js';
import { SettingsService } from '../modules/settings/settings.service.js';
import { SiteService } from '../modules/site/site.service.js';
// Types déjà définis.
import {
  ArticleSummaryType,
  CategoryType,
  ChannelGqlType,
  CommuniqueType,
  FileInfoType,
  ImageType,
  LivePageType,
  LiveType,
  NamedRefType,
  NewscastType,
  PageType,
  PlayerType,
} from './types.js';

// Coordonnées et réglages publics du site.
@ObjectType('Settings')
export class SettingsType {
  // Nom officiel.
  @Field(() => String, { nullable: true }) siteName!: string | null;
  // Logo modifiable par l'administration.
  @Field(() => String, { nullable: true }) logoUrl!: string | null;
  // Photo du bloc « Communiqué du Conseil des ministres ».
  @Field(() => String, { nullable: true }) communiquePhotoUrl!: string | null;
  // Adresse postale.
  @Field(() => String, { nullable: true }) address!: string | null;
  // Téléphone.
  @Field(() => String, { nullable: true }) phone!: string | null;
  // Adresse électronique de contact.
  @Field(() => String, { nullable: true }) email!: string | null;
  // Page Facebook.
  @Field(() => String, { nullable: true }) facebook!: string | null;
  // Compte X.
  @Field(() => String, { nullable: true }) x!: string | null;
  // Chaîne YouTube.
  @Field(() => String, { nullable: true }) youtube!: string | null;
  // Année affichée dans le copyright, calculée par le serveur.
  @Field(() => Int) copyrightYear!: number;
}

// Créneau de journal télévisé.
@ObjectType('NewscastSlot')
export class NewscastSlotType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Libellé.
  @Field(() => String) label!: string;
  // Heure de Bamako.
  @Field(() => String) time!: string;
  // Chaîne.
  @Field(() => NamedRefType) channel!: NamedRefType;
}

// Émission.
@ObjectType('Program')
export class ProgramType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Présentation.
  @Field(() => String) description!: string;
  // Animateur ou animatrice.
  @Field(() => String, { nullable: true }) hostName!: string | null;
  // Présente aussi dans la rubrique Sport.
  @Field(() => Boolean) isSport!: boolean;
  // Chaîne.
  @Field(() => NamedRefType) channel!: NamedRefType;
  // Région associée.
  @Field(() => NamedRefType, { nullable: true }) region!: NamedRefType | null;
  // Visuel.
  @Field(() => ImageType, { nullable: true }) cover!: ImageType | null;
}

// Page d'émissions.
@ObjectType('ProgramPage')
export class ProgramPageType extends PageType {
  // Éléments.
  @Field(() => [ProgramType]) items!: ProgramType[];
}

// Épisode d'une émission.
@ObjectType('Episode')
export class EpisodeType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Présentation.
  @Field(() => String) description!: string;
  // Durée en secondes.
  @Field(() => Int, { nullable: true }) durationSec!: number | null;
  // Transcription, quand elle existe (accessibilité).
  @Field(() => String, { nullable: true }) transcript!: string | null;
  // Date de diffusion.
  @Field(() => GraphQLISODateTime, { nullable: true }) airedAt!: Date | null;
  // Lecteur.
  @Field(() => PlayerType, { nullable: true }) player!: PlayerType | null;
}

// Page d'épisodes.
@ObjectType('EpisodePage')
export class EpisodePageType extends PageType {
  // Éléments.
  @Field(() => [EpisodeType]) items!: EpisodeType[];
}

// Émission avec ses épisodes.
@ObjectType('ProgramDetail')
export class ProgramDetailType extends ProgramType {
  // Épisodes publiés, paginés.
  @Field(() => EpisodePageType) episodes!: EpisodePageType;
}

// Document de la Direction (appel d'offres, tarifs, biographie).
@ObjectType('InstitutionalDocument')
export class InstitutionalDocumentType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Type.
  @Field(() => String) type!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Présentation.
  @Field(() => String) description!: string;
  // Année.
  @Field(() => Int, { nullable: true }) year!: number | null;
  // Région.
  @Field(() => NamedRefType, { nullable: true }) region!: NamedRefType | null;
  // Date limite d'un appel d'offres.
  @Field(() => GraphQLISODateTime, { nullable: true }) deadlineAt!: Date | null;
  // Date de publication.
  @Field(() => GraphQLISODateTime, { nullable: true }) publishedAt!: Date | null;
  // Fichier à télécharger.
  @Field(() => FileInfoType, { nullable: true }) file!: FileInfoType | null;
}

// Page de documents.
@ObjectType('InstitutionalDocumentPage')
export class InstitutionalDocumentPageType extends PageType {
  // Éléments.
  @Field(() => [InstitutionalDocumentType]) items!: InstitutionalDocumentType[];
}

// Un mois qui contient des communiqués, pour construire les filtres.
@ObjectType('CommuniqueArchiveEntry')
export class CommuniqueArchiveEntryType {
  // Année.
  @Field(() => Int) year!: number;
  // Mois (1 à 12).
  @Field(() => Int) month!: number;
  // Nombre de communiqués ce mois-là.
  @Field(() => Int) count!: number;
}

// Élément du héros de l'accueil : un seul des trois champs est rempli selon « kind ».
@ObjectType('HeroItem')
export class HeroItemType {
  // DIRECT, JOURNAL ou ARTICLE.
  @Field(() => String) kind!: string;
  // Direct en cours.
  @Field(() => LiveType, { nullable: true }) live?: LiveType;
  // Journal du jour.
  @Field(() => NewscastType, { nullable: true }) newscast?: NewscastType;
  // Article vedette.
  @Field(() => ArticleSummaryType, { nullable: true }) article?: ArticleSummaryType;
}

// Tout ce qu'affiche la page d'accueil, en une seule requête.
@ObjectType('Home')
export class HomeType {
  // Jour éditorial à Bamako (AAAA-MM-JJ).
  @Field(() => String) today!: string;
  // Moment où la réponse a été calculée.
  @Field(() => GraphQLISODateTime) generatedAt!: Date;
  // Réglages (logo, coordonnées...).
  @Field(() => SettingsType) settings!: SettingsType;
  // Les cinq chaînes.
  @Field(() => [ChannelGqlType]) channels!: ChannelGqlType[];
  // Catégories (tags).
  @Field(() => [CategoryType]) categories!: CategoryType[];
  // Bandeau « À LA UNE ».
  @Field(() => [ArticleSummaryType]) ticker!: ArticleSummaryType[];
  // Héros : directs, puis journaux du jour, puis articles.
  @Field(() => [HeroItemType]) hero!: HeroItemType[];
  // Derniers articles.
  @Field(() => [ArticleSummaryType]) latestArticles!: ArticleSummaryType[];
  // Directs en cours.
  @Field(() => [LiveType]) liveNow!: LiveType[];
  // Derniers replays.
  @Field(() => [LiveType]) replays!: LiveType[];
  // Derniers journaux.
  @Field(() => [NewscastType]) newscasts!: NewscastType[];
  // Derniers communiqués.
  @Field(() => [CommuniqueType]) communiques!: CommuniqueType[];
  // Appels d'offres récents.
  @Field(() => [InstitutionalDocumentType]) tenders!: InstitutionalDocumentType[];
  // Émissions.
  @Field(() => [ProgramType]) programs!: ProgramType[];
}

// Convertit les réglages (clés à points) vers le type GraphQL.
function toSettings(raw: Record<string, unknown>): SettingsType {
  // Lecture d'une valeur texte, ou null.
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : null);
  // Correspondance clé par clé.
  return {
    siteName: text('site.name'),
    logoUrl: text('site.logoUrl'),
    communiquePhotoUrl: text('site.communiquePhotoUrl'),
    address: text('contact.address'),
    phone: text('contact.phone'),
    email: text('contact.email'),
    facebook: text('social.facebook'),
    x: text('social.x'),
    youtube: text('social.youtube'),
    copyrightYear: Number(raw['site.copyrightYear'] ?? new Date().getUTCFullYear()),
  };
}

// Résolveur public du site.
@Resolver()
@Public()
export class SiteResolver {
  // NestJS nous fournit les services.
  constructor(
    private readonly site: SiteService,
    private readonly settings: SettingsService,
    private readonly broadcast: BroadcastService,
    private readonly institution: InstitutionService,
    private readonly lives: LivesService,
  ) {}

  // Page d'accueil complète.
  @Query(() => HomeType, { name: 'home' })
  async home() {
    // Même agrégation que GET /api/v1/home.
    const home = await this.site.home();
    // Seuls les réglages changent de forme.
    return { ...home, settings: toSettings(home.settings) };
  }

  // Réglages publics seuls (en-tête et pied de page).
  @Query(() => SettingsType, { name: 'settings' })
  async siteSettings() {
    // On convertit les clés à points.
    return toSettings(await this.settings.publicSettings());
  }

  // Créneaux des journaux télévisés.
  @Query(() => [NewscastSlotType], { name: 'newscastSlots' })
  newscastSlots() {
    // On laisse le service faire le travail.
    return this.broadcast.slots();
  }

  // Émissions, filtrables par chaîne, région ou sport.
  @Query(() => ProgramPageType, { name: 'programs' })
  programs(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('channel', { type: () => String, nullable: true }) channel?: string,
    @Args('region', { type: () => String, nullable: true }) region?: string,
    @Args('sport', { type: () => Boolean, nullable: true }) sport?: boolean,
    @Args('sort', { type: () => String, nullable: true }) sort?: string,
  ) {
    // Le schéma REST attend « sport » sous forme de texte.
    const input = { page, pageSize, channel, region, sort, sport: sport?.toString() };
    // Même validation que REST.
    return this.broadcast.programs(validate(programQuerySchema, withoutNulls(input)));
  }

  // Une émission et ses épisodes.
  @Query(() => ProgramDetailType, { name: 'program' })
  program(
    @Args('slug', { type: () => String }) slug: string,
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
  ) {
    // Pagination des épisodes.
    const pagination = validate(paginationSchema, withoutNulls({ page, pageSize }));
    // On laisse le service faire le travail.
    return this.broadcast.program(validate(slugSchema, slug), pagination);
  }

  // Documents de la Direction.
  @Query(() => InstitutionalDocumentPageType, { name: 'documents' })
  documents(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('type', { type: () => String, nullable: true }) type?: string,
    @Args('year', { type: () => Int, nullable: true }) year?: number,
    @Args('region', { type: () => String, nullable: true }) region?: string,
    @Args('sort', { type: () => String, nullable: true }) sort?: string,
  ) {
    // Même validation que REST.
    return this.institution.documents(
      validate(documentQuerySchema, withoutNulls({ page, pageSize, type, year, region, sort })),
    );
  }

  // Un communiqué.
  @Query(() => CommuniqueType, { name: 'communique' })
  communique(@Args('slug', { type: () => String }) slug: string) {
    // On laisse le service faire le travail.
    return this.institution.communique(validate(slugSchema, slug));
  }

  // Années et mois qui contiennent des communiqués.
  @Query(() => [CommuniqueArchiveEntryType], { name: 'communiqueArchive' })
  communiqueArchive() {
    // On laisse le service faire le travail.
    return this.institution.communiqueArchive();
  }

  // Directs en cours et annoncés.
  @Query(() => LivePageType, { name: 'lives' })
  upcomingLives(
    @Args('page', { type: () => Int, nullable: true }) page?: number,
    @Args('pageSize', { type: () => Int, nullable: true }) pageSize?: number,
    @Args('channel', { type: () => String, nullable: true }) channel?: string,
  ) {
    // Même validation que REST.
    return this.lives.upcoming(
      validate(liveQuerySchema, withoutNulls({ page, pageSize, channel })),
    );
  }

  // Page d'un direct, qui devient celle du replay à la même adresse.
  @Query(() => LiveType, { name: 'live' })
  live(@Args('slug', { type: () => String }) slug: string) {
    // On laisse le service faire le travail.
    return this.lives.getPublic(validate(slugSchema, slug));
  }
}

// GraphQL envoie « null » pour un argument absent : on le retire avant la validation Zod.
function withoutNulls(input: Record<string, unknown>) {
  // On ne garde que les valeurs réellement fournies.
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null && value !== undefined),
  );
}
