// Types GraphQL exposés (approche « code d'abord »).

// Décorateurs GraphQL.
import {
  type ArgsOptions,
  Field,
  GraphQLISODateTime,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
// Statuts et actions du domaine.
import { EDITORIAL_ACTIONS, EDITORIAL_STATUSES, LIVE_STATUSES } from '@ortm/domain';
// Type générique de schéma Zod.
import type { z } from 'zod';

// Convertit une liste de valeurs en énumération GraphQL.
const toEnum = <T extends string>(values: readonly T[]) =>
  Object.fromEntries(values.map((value) => [value, value])) as { [K in T]: K };

// Statuts éditoriaux.
export const EditorialStatusEnum = toEnum(EDITORIAL_STATUSES);
// Actions éditoriales.
export const EditorialActionEnum = toEnum(EDITORIAL_ACTIONS);
// Statuts de direct.
export const LiveStatusEnum = toEnum(LIVE_STATUSES);
// Enregistrement dans le schéma.
registerEnumType(EditorialStatusEnum, { name: 'EditorialStatus' });
registerEnumType(EditorialActionEnum, { name: 'EditorialAction' });
registerEnumType(LiveStatusEnum, { name: 'LiveStatus' });

// Options de l'argument « sort » d'une liste GraphQL.
// L'argument reste un simple texte, mais sa description donne les valeurs permises et la valeur
// par défaut. Le texte vient du schéma Zod partagé avec REST : les deux documentations disent
// donc toujours la même chose, et une valeur hors liste est refusée de la même façon.
export function sortArg(schema: { readonly shape: { readonly sort: z.ZodType } }) {
  // Valeur obtenue quand le client n'envoie rien.
  const fallback = String(schema.shape.sort.parse(undefined));
  // Texte facultatif, avec sa documentation.
  return {
    type: () => String,
    nullable: true,
    description: `${schema.shape.sort.description} (par défaut : ${fallback})`,
  } satisfies ArgsOptions;
}

// Image publique.
@ObjectType('Image')
export class ImageType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Adresse.
  @Field(() => String) url!: string;
  // Texte alternatif.
  @Field(() => String) altText!: string;
  // Crédit.
  @Field(() => String) credit!: string;
}

// Référence nommée (catégorie, région, chaîne).
@ObjectType('NamedRef')
export class NamedRefType {
  // Nom.
  @Field(() => String) name!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
}

// Catégorie.
@ObjectType('Category')
export class CategoryType extends NamedRefType {
  // Identifiant.
  @Field(() => ID) id!: string;
}

// Région.
@ObjectType('Region')
export class RegionGqlType extends NamedRefType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Type.
  @Field(() => String) type!: string;
  // Chef-lieu.
  @Field(() => String, { nullable: true }) capital!: string | null;
}

// Chaîne.
@ObjectType('Channel')
export class ChannelGqlType extends NamedRefType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Famille.
  @Field(() => String) type!: string;
  // Logo.
  @Field(() => ImageType, { nullable: true }) logo!: ImageType | null;
  // Flux continu.
  @Field(() => String, { nullable: true }) streamUrl!: string | null;
  // Type du flux continu : HLS, AUDIO ou YOUTUBE (le site choisit son lecteur avec).
  @Field(() => String, { nullable: true }) streamKind!: string | null;
  // Présentation.
  @Field(() => String, { nullable: true }) description!: string | null;
  // Page de la chaîne sur l'ancien site.
  @Field(() => String, { nullable: true }) websiteUrl!: string | null;
}

// Résumé d'article.
@ObjectType('ArticleSummary')
export class ArticleSummaryType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Chapeau.
  @Field(() => String) excerpt!: string;
  // Signature.
  @Field(() => String) byline!: string;
  // Illustration.
  @Field(() => ImageType, { nullable: true }) hero!: ImageType | null;
  // Région.
  @Field(() => NamedRefType, { nullable: true }) region!: NamedRefType | null;
  // Catégories.
  @Field(() => [CategoryType]) categories!: CategoryType[];
  // Publication.
  @Field(() => GraphQLISODateTime, { nullable: true }) publishedAt!: Date | null;
  // Date affichable.
  @Field(() => String, { nullable: true }) publishedLabel!: string | null;
  // Dernière modification, pour le plan du site et les moteurs de recherche.
  @Field(() => GraphQLISODateTime) updatedAt!: Date;
  // À la une.
  @Field(() => Boolean) isFeatured!: boolean;
}

// Article complet.
@ObjectType('Article')
export class ArticleType extends ArticleSummaryType {
  // Corps HTML assaini.
  @Field(() => String) body!: string;
  // Articles liés.
  @Field(() => [ArticleSummaryType]) related!: ArticleSummaryType[];
}

// Relecture.
@ObjectType('ArticleReview')
export class ArticleReviewType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Version relue.
  @Field(() => Int) version!: number;
  // Décision.
  @Field(() => String) decision!: string;
  // Commentaire.
  @Field(() => String) comment!: string;
  // Relecteur.
  @Field(() => String) reviewer!: string;
  // Date.
  @Field(() => GraphQLISODateTime) createdAt!: Date;
}

// Article vu du back-office.
@ObjectType('AdminArticle')
export class AdminArticleType extends ArticleSummaryType {
  // Corps HTML assaini.
  @Field(() => String) body!: string;
  // Statut.
  @Field(() => EditorialStatusEnum) status!: keyof typeof EditorialStatusEnum;
  // Version.
  @Field(() => Int) version!: number;
  // Auteur.
  @Field(() => ID) authorId!: string;
  // Nom de l'auteur.
  @Field(() => String) authorName!: string;
  // Publication programmée.
  @Field(() => GraphQLISODateTime, { nullable: true }) scheduledAt!: Date | null;
  // Actions possibles.
  @Field(() => [EditorialActionEnum])
  availableActions!: (keyof typeof EditorialActionEnum)[];
  // Relectures.
  @Field(() => [ArticleReviewType]) reviews!: ArticleReviewType[];
}

// Informations de pagination.
@ObjectType({ isAbstract: true })
export abstract class PageType {
  // Total.
  @Field(() => Int) total!: number;
  // Page.
  @Field(() => Int) page!: number;
  // Taille.
  @Field(() => Int) pageSize!: number;
  // Nombre de pages.
  @Field(() => Int) pageCount!: number;
}

// Page d'articles.
@ObjectType('ArticlePage')
export class ArticlePageType extends PageType {
  // Éléments.
  @Field(() => [ArticleSummaryType]) items!: ArticleSummaryType[];
}

// Page d'articles du back-office.
@ObjectType('AdminArticlePage')
export class AdminArticlePageType extends PageType {
  // Éléments.
  @Field(() => [AdminArticleType]) items!: AdminArticleType[];
}

// Lecteur audiovisuel.
@ObjectType('Player')
export class PlayerType {
  // Type.
  @Field(() => String) kind!: string;
  // Vidéo YouTube.
  @Field(() => String, { nullable: true }) videoId!: string | null;
  // Adresse.
  @Field(() => String) url!: string;
}

// Direct ou replay.
@ObjectType('Live')
export class LiveType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Description.
  @Field(() => String) description!: string;
  // Statut.
  @Field(() => LiveStatusEnum) status!: keyof typeof LiveStatusEnum;
  // En direct.
  @Field(() => Boolean) isLive!: boolean;
  // Chaîne.
  @Field(() => NamedRefType, { nullable: true }) channel!: NamedRefType | null;
  // Début prévu.
  @Field(() => GraphQLISODateTime) scheduledStartAt!: Date;
  // Début réel.
  @Field(() => GraphQLISODateTime, { nullable: true }) startedAt!: Date | null;
  // Fin réelle.
  @Field(() => GraphQLISODateTime, { nullable: true }) endedAt!: Date | null;
  // Vignette.
  @Field(() => ImageType, { nullable: true }) thumbnail!: ImageType | null;
  // Lecteur.
  @Field(() => PlayerType, { nullable: true }) player!: PlayerType | null;
  // Message.
  @Field(() => String, { nullable: true }) notice!: string | null;
}

// Page de directs.
@ObjectType('LivePage')
export class LivePageType extends PageType {
  // Éléments.
  @Field(() => [LiveType]) items!: LiveType[];
}

// Journal télévisé.
// Créneau d'un journal, tel qu'il est rattaché à une édition.
@ObjectType('NewscastSlotRef')
export class NewscastSlotRefType {
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Libellé (« Journal de 20H »).
  @Field(() => String) label!: string;
  // Heure de Bamako.
  @Field(() => String) time!: string;
}

// Fichier téléchargeable : on donne le chemin contrôlé par l'API, jamais l'emplacement réel.
@ObjectType('FileInfo')
export class FileInfoType {
  // Nom d'origine.
  @Field(() => String) name!: string;
  // Type du fichier.
  @Field(() => String) mimeType!: string;
  // Poids en octets.
  @Field(() => Int) sizeBytes!: number;
  // Chemin de téléchargement.
  @Field(() => String) downloadPath!: string;
}

@ObjectType('Newscast')
export class NewscastType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Sommaire.
  @Field(() => String) summary!: string;
  // Jour de diffusion.
  @Field(() => String) airDate!: string;
  // Chaîne.
  @Field(() => NamedRefType) channel!: NamedRefType;
  // Lecteur.
  @Field(() => PlayerType, { nullable: true }) player!: PlayerType | null;
  // Créneau.
  @Field(() => NewscastSlotRefType) slot!: NewscastSlotRefType;
  // Vignette.
  @Field(() => ImageType, { nullable: true }) thumbnail!: ImageType | null;
}

// Page de journaux.
@ObjectType('NewscastPage')
export class NewscastPageType extends PageType {
  // Éléments.
  @Field(() => [NewscastType]) items!: NewscastType[];
}

// Communiqué.
@ObjectType('Communique')
export class CommuniqueType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Identifiant d'URL.
  @Field(() => String) slug!: string;
  // Titre.
  @Field(() => String) title!: string;
  // Session.
  @Field(() => String) sessionDate!: string;
  // Corps.
  @Field(() => String) body!: string;
  // Pièce jointe.
  @Field(() => FileInfoType, { nullable: true }) file!: FileInfoType | null;
}

// Page de communiqués.
@ObjectType('CommuniquePage')
export class CommuniquePageType extends PageType {
  // Éléments.
  @Field(() => [CommuniqueType]) items!: CommuniqueType[];
}

// Compte connecté.
@ObjectType('Me')
export class MeType {
  // Identifiant.
  @Field(() => ID) id!: string;
  // Nom d'utilisateur.
  @Field(() => String) username!: string;
  // Nom affiché.
  @Field(() => String) displayName!: string;
  // Rôle.
  @Field(() => String) role!: string;
  // Permissions effectives.
  @Field(() => [String]) permissions!: string[];
}

// Création d'article.
@InputType()
export class CreateArticleGqlInput {
  // Titre.
  @Field(() => String) title!: string;
  // Chapeau.
  @Field(() => String, { nullable: true }) excerpt?: string;
  // Corps HTML.
  @Field(() => String, { nullable: true }) body?: string;
  // Signature.
  @Field(() => String, { nullable: true }) byline?: string;
  // Illustration.
  @Field(() => ID, { nullable: true }) heroId?: string;
  // Région.
  @Field(() => ID, { nullable: true }) regionId?: string;
  // Catégories.
  @Field(() => [ID], { nullable: true }) categoryIds?: string[];
}

// Modification d'article.
@InputType()
export class UpdateArticleGqlInput {
  // Version lue.
  @Field(() => Int) version!: number;
  // Titre.
  @Field(() => String, { nullable: true }) title?: string;
  // Chapeau.
  @Field(() => String, { nullable: true }) excerpt?: string;
  // Corps HTML.
  @Field(() => String, { nullable: true }) body?: string;
  // Catégories.
  @Field(() => [ID], { nullable: true }) categoryIds?: string[];
}

// Action éditoriale.
@InputType()
export class TransitionGqlInput {
  // Action.
  @Field(() => EditorialActionEnum) action!: keyof typeof EditorialActionEnum;
  // Version lue.
  @Field(() => Int) version!: number;
  // Commentaire de relecture.
  @Field(() => String, { nullable: true }) comment?: string;
  // Motif de retrait.
  @Field(() => String, { nullable: true }) reason?: string;
  // Date de publication programmée.
  @Field(() => String, { nullable: true }) scheduledAt?: string;
}
