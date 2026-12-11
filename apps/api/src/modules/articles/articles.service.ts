// Articles : rédaction, relecture, publication et consultation publique.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Règles et types du domaine.
import {
  availableActions,
  can,
  canEditArticle,
  canTransition,
  EDITORIAL_TRANSITIONS,
  formatPublicationDate,
  slugify,
  type AdminArticleQuery,
  type ArticleQuery,
  type ArticleTransitionInput,
  type CreateArticleInput,
  type FeatureArticleInput,
  type UpdateArticleInput,
} from '@ortm/domain';
// Types Prisma.
import { Prisma } from '@ortm/database';
// Acteur.
import { assertCan, type AuthenticatedActor } from '../../common/actor.js';
// Suffixe aléatoire.
import { randomSuffix } from '../../common/crypto.js';
// Erreurs.
import { badRequest, conflict, forbidden, notFound } from '../../common/errors.js';
// Assainissement.
import { cleanHtml, cleanText } from '../../common/html.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RevalidationService } from '../../infra/revalidation.service.js';
// Services métier.
import { MediaService } from '../media/media.service.js';
import { SettingsService } from '../settings/settings.service.js';

// Relations nécessaires à l'affichage public.
const PUBLIC_INCLUDE = {
  author: { select: { displayName: true } },
  hero: true,
  region: { select: { name: true, slug: true } },
  categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
} satisfies Prisma.ArticleInclude;

// Relations supplémentaires pour le back-office.
const ADMIN_INCLUDE = {
  ...PUBLIC_INCLUDE,
  reviews: {
    orderBy: { createdAt: 'desc' },
    include: { reviewer: { select: { displayName: true } } },
  },
} satisfies Prisma.ArticleInclude;

// Article chargé pour l'affichage public.
type PublicRow = Prisma.ArticleGetPayload<{ include: typeof PUBLIC_INCLUDE }>;
// Article chargé pour le back-office.
type AdminRow = Prisma.ArticleGetPayload<{ include: typeof ADMIN_INCLUDE }>;

// Tris publics : chaque valeur autorisée correspond à un ordre précis (l'identifiant départage).
const PUBLIC_SORTS: Record<
  Exclude<ArticleQuery['sort'], 'pertinence'>,
  Prisma.ArticleOrderByWithRelationInput[]
> = {
  recent: [{ publishedAt: 'desc' }, { id: 'desc' }],
  ancien: [{ publishedAt: 'asc' }, { id: 'asc' }],
  titre: [{ title: 'asc' }, { id: 'asc' }],
};

// Tris du back-office.
const ADMIN_SORTS: Record<AdminArticleQuery['sort'], Prisma.ArticleOrderByWithRelationInput[]> = {
  modifie: [{ updatedAt: 'desc' }, { id: 'desc' }],
  cree: [{ createdAt: 'desc' }, { id: 'desc' }],
  titre: [{ title: 'asc' }, { id: 'asc' }],
};

// Actions qui font apparaître ou disparaître un article du site public : après chacune, on
// demande au site de rafraîchir ses pages.
const PUBLIC_ACTIONS: ReadonlySet<ArticleTransitionInput['action']> = new Set([
  'PUBLIER',
  'DEPUBLIER',
  'ARCHIVER',
]);

// Nombre maximal de résultats d'une recherche textuelle.
const SEARCH_LIMIT = 500;

// Filtre unique définissant ce qu'un visiteur peut voir.
export function publicArticleWhere(now = new Date()): Prisma.ArticleWhereInput {
  // Publié, échu et non supprimé (même règle que isPublic dans le domaine).
  return { status: 'PUBLIE', publishedAt: { lte: now }, deletedAt: null };
}

// Service des articles.
@Injectable()
export class ArticlesService {
  // Services injectés par NestJS.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly settings: SettingsService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Représentations

  // Résumé public : aucun champ interne.
  toSummary(article: PublicRow) {
    // Champs choisis un à un (liste blanche).
    return {
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt,
      // Signature saisie, sinon nom de l'auteur.
      byline: article.byline ?? article.author.displayName,
      hero: this.media.image(article.hero),
      region: article.region,
      categories: article.categories.map((item) => item.category),
      publishedAt: article.publishedAt,
      // Format « JJ MM, AAAA » demandé.
      publishedLabel: article.publishedAt ? formatPublicationDate(article.publishedAt) : null,
      updatedAt: article.updatedAt,
      isFeatured:
        article.isFeatured && (!article.featuredUntil || article.featuredUntil > new Date()),
    };
  }

  // Représentation du back-office.
  private toAdmin(article: AdminRow) {
    // Résumé enrichi.
    return {
      ...this.toSummary(article),
      body: article.body,
      status: article.status,
      version: article.version,
      authorId: article.authorId,
      authorName: article.author.displayName,
      heroId: article.heroId,
      regionId: article.regionId,
      featuredRank: article.featuredRank,
      featuredUntil: article.featuredUntil,
      submittedAt: article.submittedAt,
      approvedAt: article.approvedAt,
      scheduledAt: article.scheduledAt,
      archivedAt: article.archivedAt,
      archiveReason: article.archiveReason,
      createdAt: article.createdAt,
      // Actions possibles depuis ce statut (l'API revérifie toujours les droits).
      availableActions: availableActions(article.status),
      reviews: article.reviews.map((review) => ({
        id: review.id,
        version: review.version,
        decision: review.decision,
        comment: review.comment,
        reviewer: review.reviewer.displayName,
        createdAt: review.createdAt,
      })),
    };
  }

  // Consultation publique

  // Identifiants correspondant à une recherche en français, sans accents obligatoires.
  private async searchIds(q: string): Promise<string[]> {
    // Requête paramétrée : aucune concaténation de texte.
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM articles
      WHERE deleted_at IS NULL
        AND ortm_article_document(title, excerpt, body)
            @@ websearch_to_tsquery('french', ortm_unaccent(${q}))
      ORDER BY ts_rank(
        ortm_article_document(title, excerpt, body),
        websearch_to_tsquery('french', ortm_unaccent(${q}))
      ) DESC
      LIMIT ${SEARCH_LIMIT}
    `;
    // Identifiants seuls.
    return rows.map((row) => row.id);
  }

  // Liste publique filtrée et paginée.
  async listPublic(query: ArticleQuery) {
    // Filtres cumulés.
    const where: Prisma.ArticleWhereInput = {
      AND: [
        // Visibilité.
        publicArticleWhere(),
        // Catégorie.
        query.category
          ? {
              categories: {
                some: { category: { slug: query.category, isActive: true } },
              },
            }
          : {},
        // Région.
        query.region ? { region: { slug: query.region } } : {},
        // À la une, non échue.
        query.featured
          ? {
              isFeatured: true,
              OR: [{ featuredUntil: null }, { featuredUntil: { gt: new Date() } }],
            }
          : {},
        // Période (Bamako est à UTC+0 toute l'année).
        query.from ? { publishedAt: { gte: new Date(`${query.from}T00:00:00Z`) } } : {},
        query.to ? { publishedAt: { lte: new Date(`${query.to}T23:59:59.999Z`) } } : {},
        // Recherche textuelle.
        query.q ? { id: { in: await this.searchIds(query.q) } } : {},
      ],
    };
    // La pertinence n'a de sens qu'avec une recherche.
    if (query.sort === 'pertinence') {
      // Sans texte cherché, on ne sait pas classer.
      if (!query.q)
        throw badRequest('Le tri par pertinence demande une recherche', 'TRI_INVALIDE', [
          { field: 'sort', message: 'Ajoutez le paramètre q ou choisissez un autre tri' },
        ]);
      // Classement fait par PostgreSQL, puis pagination en mémoire (500 résultats au plus).
      return this.listByRelevance(where, query);
    }
    // À la une : l'ordre choisi par la rédaction passe avant le tri par défaut.
    const orderBy: Prisma.ArticleOrderByWithRelationInput[] =
      query.featured && query.sort === 'recent'
        ? [{ featuredRank: 'desc' }, { publishedAt: 'desc' }]
        : PUBLIC_SORTS[query.sort];
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.article.findMany({
        where,
        orderBy,
        include: PUBLIC_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.article.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toSummary(row)),
      total,
      query,
    );
  }

  // Liste classée par pertinence : l'ordre vient de la recherche plein texte.
  private async listByRelevance(where: Prisma.ArticleWhereInput, query: ArticleQuery) {
    // Ordre de pertinence calculé par PostgreSQL.
    const ranked = await this.searchIds(query.q ?? '');
    // On garde seulement ceux qui passent les autres filtres (visibilité, catégorie...).
    const allowed = new Set(
      (await this.prisma.client.article.findMany({ where, select: { id: true } })).map(
        (row) => row.id,
      ),
    );
    // Identifiants dans l'ordre de pertinence.
    const ids = ranked.filter((id) => allowed.has(id));
    // Identifiants de la page demandée.
    const { skip, take } = pageArgs(query);
    const pageIds = ids.slice(skip, skip + take);
    // Articles de la page, remis dans l'ordre de pertinence.
    const rows = await this.prisma.client.article.findMany({
      where: { id: { in: pageIds } },
      include: PUBLIC_INCLUDE,
    });
    rows.sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id));
    // Même forme de page que les autres listes.
    return toPage(
      rows.map((row) => this.toSummary(row)),
      ids.length,
      query,
    );
  }

  // Article public et articles liés.
  async getPublic(slug: string) {
    // Recherche limitée au contenu visible.
    const article = await this.prisma.client.article.findFirst({
      where: { AND: [{ slug }, publicArticleWhere()] },
      include: PUBLIC_INCLUDE,
    });
    // Absent ou non publié : même réponse.
    if (!article) throw notFound('Article introuvable');
    // Articles partageant une catégorie.
    const related = await this.prisma.client.article.findMany({
      where: {
        AND: [
          publicArticleWhere(),
          { id: { not: article.id } },
          {
            categories: {
              some: {
                categoryId: { in: article.categories.map((item) => item.categoryId) },
              },
            },
          },
        ],
      },
      orderBy: { publishedAt: 'desc' },
      take: 4,
      include: PUBLIC_INCLUDE,
    });
    // On renvoie le résultat.
    return {
      ...this.toSummary(article),
      body: article.body,
      related: related.map((row) => this.toSummary(row)),
    };
  }

  // Back-office

  // Filtre limitant un journaliste à ses propres articles.
  private visibleWhere(actor: AuthenticatedActor): Prisma.ArticleWhereInput {
    // Lecture étendue ou personnelle.
    return can(actor, 'article:read:any') ? {} : { authorId: actor.id };
  }

  // Liste du back-office.
  async listAdmin(actor: AuthenticatedActor, query: AdminArticleQuery) {
    // Filtres cumulés.
    const where: Prisma.ArticleWhereInput = {
      AND: [
        { deletedAt: null },
        // Droit de lecture.
        this.visibleWhere(actor),
        // Statut.
        query.status ? { status: query.status } : {},
        // Mes articles.
        query.mine ? { authorId: actor.id } : {},
        // Recherche textuelle.
        query.q ? { id: { in: await this.searchIds(query.q) } } : {},
      ],
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.article.findMany({
        where,
        orderBy: ADMIN_SORTS[query.sort],
        include: ADMIN_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.article.count({ where }),
    ]);
    // On renvoie la page.
    return toPage(
      rows.map((row) => this.toAdmin(row)),
      total,
      query,
    );
  }

  // Charge un article que l'acteur a le droit de voir.
  private async load(actor: AuthenticatedActor, id: string): Promise<AdminRow> {
    // Recherche filtrée : l'article d'autrui « n'existe pas » pour un journaliste.
    const article = await this.prisma.client.article.findFirst({
      where: { AND: [{ id, deletedAt: null }, this.visibleWhere(actor)] },
      include: ADMIN_INCLUDE,
    });
    // Absent ou invisible.
    if (!article) throw notFound('Article introuvable');
    // Article.
    return article;
  }

  // Détail du back-office (sert aussi d'aperçu).
  async getAdmin(actor: AuthenticatedActor, id: string) {
    // Lecture avec contrôle des droits.
    return this.toAdmin(await this.load(actor, id));
  }

  // Versions enregistrées.
  async revisions(actor: AuthenticatedActor, id: string) {
    // Contrôle d'accès.
    await this.load(actor, id);
    // Historique.
    return this.prisma.client.articleRevision.findMany({
      where: { articleId: id },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        title: true,
        excerpt: true,
        body: true,
        createdAt: true,
        editor: { select: { displayName: true } },
      },
    });
  }

  // Produit un identifiant d'URL libre.
  private async uniqueSlug(title: string, exceptId?: string): Promise<string> {
    // Base lisible.
    const base = slugify(title) || 'article';
    // Déjà utilisé par un autre article ?
    const taken = await this.prisma.client.article.findFirst({
      where: { slug: base, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    // Suffixe aléatoire en cas de collision.
    return taken ? `${base}-${randomSuffix()}` : base;
  }

  // Vérifie que les catégories existent et sont actives.
  private async assertCategories(ids: string[]): Promise<void> {
    // Liste sans doublon.
    const unique = [...new Set(ids)];
    // Comptage.
    const count = await this.prisma.client.category.count({
      where: { id: { in: unique }, isActive: true },
    });
    // Catégorie inconnue.
    if (count !== unique.length)
      throw badRequest('Catégorie inconnue', 'CATEGORIE_INVALIDE', [
        { field: 'categoryIds', message: 'Choisissez parmi les catégories existantes' },
      ]);
  }

  // Crée un brouillon appartenant à l'acteur.
  async create(actor: AuthenticatedActor, input: CreateArticleInput) {
    // Références valides.
    await this.assertCategories(input.categoryIds);
    await this.media.assertPublicImage(input.heroId);
    // Textes assainis.
    const title = cleanText(input.title);
    // Le titre peut devenir vide après assainissement.
    if (!title) throw badRequest('Titre invalide', 'TITRE_INVALIDE');
    // Contenu.
    const content = {
      title,
      excerpt: cleanText(input.excerpt),
      body: cleanHtml(input.body),
    };
    // Identifiant d'URL.
    const slug = await this.uniqueSlug(title);
    // Une transaction : tout passe ou rien ne passe.
    const id = await this.prisma.transaction(async (tx) => {
      // Article.
      const article = await tx.article.create({
        data: {
          ...content,
          slug,
          byline: input.byline ? cleanText(input.byline) : null,
          heroId: input.heroId ?? null,
          regionId: input.regionId ?? null,
          authorId: actor.id,
          // Catégories sans doublon.
          categories: {
            create: [...new Set(input.categoryIds)].map((categoryId) => ({ categoryId })),
          },
          // Première version.
          revisions: { create: { ...content, version: 1, editorId: actor.id } },
        },
      });
      // On note l’action dans l’audit.
      await this.audit.record(
        { action: 'article.creer', entityType: 'Article', entityId: article.id },
        tx,
      );
      // Identifiant.
      return article.id;
    });
    // Article complet.
    return this.getAdmin(actor, id);
  }

  // Vérifie le droit de modifier le texte.
  private assertEditable(actor: AuthenticatedActor, article: AdminRow): void {
    // Règle du domaine, partagée avec le back-office : auteur en brouillon ou en correction,
    // éditeur aussi pendant la relecture. Accès accordé.
    if (canEditArticle(actor, article)) return;
    // Droit existant mais statut inadapté.
    if (
      (article.authorId === actor.id && can(actor, 'article:update:own')) ||
      can(actor, 'article:update:any')
    )
      throw conflict(
        `Un article au statut ${article.status} n’est pas modifiable`,
        'STATUT_NON_MODIFIABLE',
      );
    // Aucun droit.
    throw forbidden();
  }

  // Modifie un article ; l'auteur d'origine est conservé.
  async update(actor: AuthenticatedActor, id: string, input: UpdateArticleInput) {
    // Lecture avec contrôle des droits.
    const article = await this.load(actor, id);
    // Droit de modification.
    this.assertEditable(actor, article);
    // Références valides.
    if (input.categoryIds) await this.assertCategories(input.categoryIds);
    await this.media.assertPublicImage(input.heroId);
    // Contenu résultant.
    const content = {
      title: input.title === undefined ? article.title : cleanText(input.title),
      excerpt: input.excerpt === undefined ? article.excerpt : cleanText(input.excerpt),
      body: input.body === undefined ? article.body : cleanHtml(input.body),
    };
    // Titre vide après assainissement.
    if (!content.title) throw badRequest('Titre invalide', 'TITRE_INVALIDE');
    // L'adresse reste stable dès la première publication.
    const slug =
      article.publishedAt || content.title === article.title
        ? article.slug
        : await this.uniqueSlug(content.title, id);
    // Une transaction : tout passe ou rien ne passe.
    await this.prisma.transaction(async (tx) => {
      // Verrouillage optimiste : la version ET le statut doivent être inchangés.
      const { count } = await tx.article.updateMany({
        where: { id, version: input.version, status: article.status, deletedAt: null },
        data: {
          ...content,
          slug,
          version: { increment: 1 },
          ...(input.byline === undefined
            ? {}
            : { byline: input.byline ? cleanText(input.byline) : null }),
          ...(input.heroId === undefined ? {} : { heroId: input.heroId }),
          ...(input.regionId === undefined ? {} : { regionId: input.regionId }),
        },
      });
      // Modifié entre-temps par quelqu'un d'autre.
      if (count === 0) throw this.versionConflict();
      // Catégories.
      if (input.categoryIds) {
        // Retire les anciennes.
        await tx.articleCategory.deleteMany({ where: { articleId: id } });
        // Ajoute les nouvelles.
        await tx.articleCategory.createMany({
          data: [...new Set(input.categoryIds)].map((categoryId) => ({
            articleId: id,
            categoryId,
          })),
        });
      }
      // Nouvelle version.
      await tx.articleRevision.create({
        data: {
          ...content,
          articleId: id,
          version: input.version + 1,
          editorId: actor.id,
        },
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'article.modifier',
          entityType: 'Article',
          entityId: id,
          details: { version: input.version + 1, auteur: article.authorId === actor.id },
        },
        tx,
      );
    });
    // Article à jour.
    return this.getAdmin(actor, id);
  }

  // Erreur de version.
  private versionConflict() {
    // Le client doit recharger puis réconcilier.
    return conflict(
      'L’article a été modifié entre-temps : rechargez-le avant de continuer',
      'VERSION_OBSOLETE',
    );
  }

  // Applique une action éditoriale.
  async transition(actor: AuthenticatedActor, id: string, input: ArticleTransitionInput) {
    // Lecture avec contrôle des droits.
    const article = await this.load(actor, id);
    // Règle de l'action.
    const rule = EDITORIAL_TRANSITIONS[input.action];
    // Permission.
    assertCan(actor, rule.permission);
    // On ne soumet que son article, sauf droit de corriger celui d'autrui.
    if (
      input.action === 'SOUMETTRE' &&
      article.authorId !== actor.id &&
      !can(actor, 'article:update:any')
    )
      throw forbidden();
    // Version obsolète : signalée avant le statut, plus explicite pour l'utilisateur.
    if (article.version !== input.version) throw this.versionConflict();
    // Transition permise par la machine à états ?
    if (!canTransition(article.status, input.action))
      throw conflict(
        `Action ${input.action} impossible depuis le statut ${article.status}`,
        'TRANSITION_INTERDITE',
      );
    // Complétude exigée avant relecture.
    if (input.action === 'SOUMETTRE') this.assertComplete(article);
    // Principe des quatre yeux.
    if (
      input.action === 'APPROUVER' &&
      article.authorId === actor.id &&
      (await this.settings.fourEyes())
    )
      throw forbidden('Vous ne pouvez pas approuver votre propre article', 'QUATRE_YEUX');
    // Date de référence unique.
    const now = new Date();
    // Échéance future.
    if (input.action === 'PLANIFIER' && new Date(input.scheduledAt) <= now)
      throw badRequest('La date de publication doit être future', 'DATE_PASSEE', [
        { field: 'scheduledAt', message: 'Choisissez une date future' },
      ]);
    // Tout est écrit dans une seule transaction.
    await this.prisma.transaction(async (tx) => {
      // Verrouillage optimiste.
      const { count } = await tx.article.updateMany({
        where: { id, version: input.version, status: article.status, deletedAt: null },
        data: {
          status: rule.to,
          version: { increment: 1 },
          ...this.transitionData(actor, article, input, now),
        },
      });
      // Modification simultanée.
      if (count === 0) throw this.versionConflict();
      // Relecture enregistrée.
      if (input.action === 'APPROUVER' || input.action === 'DEMANDER_CORRECTION')
        await tx.articleReview.create({
          data: {
            articleId: id,
            version: input.version,
            reviewerId: actor.id,
            decision: input.action === 'APPROUVER' ? 'APPROUVE' : 'A_CORRIGER',
            comment: cleanText(input.comment ?? ''),
          },
        });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: `article.${input.action.toLowerCase()}`,
          entityType: 'Article',
          entityId: id,
          details: {
            de: article.status,
            vers: rule.to,
            version: input.version,
            ...('reason' in input ? { motif: input.reason } : {}),
          },
        },
        tx,
      );
    });
    // Le site public change : on lui demande de rafraîchir ses pages d'articles.
    if (PUBLIC_ACTIONS.has(input.action)) this.revalidation.notify(['articles']);
    // Article à jour.
    return this.getAdmin(actor, id);
  }

  // Vérifie qu'un article est prêt à être relu.
  private assertComplete(article: AdminRow): void {
    // Champs manquants.
    const errors = [
      // Corps non vide une fois les balises retirées.
      ...(cleanText(article.body) ? [] : [{ field: 'body', message: 'Le texte est vide' }]),
      // Chapeau.
      ...(article.excerpt ? [] : [{ field: 'excerpt', message: 'Le chapeau est vide' }]),
      // Catégorie.
      ...(article.categories.length > 0
        ? []
        : [{ field: 'categoryIds', message: 'Choisissez au moins une catégorie' }]),
    ];
    // Refus détaillé.
    if (errors.length > 0) throw badRequest('L’article est incomplet', 'ARTICLE_INCOMPLET', errors);
  }

  // Données propres à chaque action.
  private transitionData(
    actor: AuthenticatedActor,
    article: AdminRow,
    input: ArticleTransitionInput,
    now: Date,
  ): Prisma.ArticleUncheckedUpdateManyInput {
    // Sélection.
    switch (input.action) {
      // Date de soumission.
      case 'SOUMETTRE':
        return { submittedAt: now };
      // Relecteur et date.
      case 'APPROUVER':
        return { approvedById: actor.id, approvedAt: now };
      // L'approbation est annulée.
      case 'DEMANDER_CORRECTION':
        return { approvedById: null, approvedAt: null };
      // La première date de publication est conservée en cas de republication.
      case 'PUBLIER':
        return { publishedAt: article.publishedAt ?? now, scheduledAt: null };
      // Échéance.
      case 'PLANIFIER':
        return { scheduledAt: new Date(input.scheduledAt) };
      // Échéance retirée.
      case 'DEPLANIFIER':
        return { scheduledAt: null };
      // Retrait temporaire : plus à la une, à relire.
      case 'DEPUBLIER':
        return {
          isFeatured: false,
          archiveReason: cleanText(input.reason),
          approvedById: null,
          approvedAt: null,
        };
      // Retrait durable.
      case 'ARCHIVER':
        return {
          isFeatured: false,
          scheduledAt: null,
          archivedAt: now,
          archiveReason: cleanText(input.reason) || 'Non précisé',
        };
      // Nouveau cycle.
      case 'RESTAURER':
        return {
          archivedAt: null,
          archiveReason: null,
          approvedById: null,
          approvedAt: null,
        };
    }
  }

  // Met à la une (ou retire) un article publié ; indépendant du statut.
  async feature(actor: AuthenticatedActor, id: string, input: FeatureArticleInput) {
    // On charge l’article en vérifiant les droits.
    await this.load(actor, id);
    // Tout est écrit dans une seule transaction.
    await this.prisma.transaction(async (tx) => {
      // Seul un article publié peut être à la une.
      const { count } = await tx.article.updateMany({
        where: {
          id,
          deletedAt: null,
          ...(input.featured ? { status: 'PUBLIE' as const } : {}),
        },
        data: {
          isFeatured: input.featured,
          featuredRank: input.rank,
          featuredUntil: input.until ? new Date(input.until) : null,
        },
      });
      // Statut inadapté.
      if (count === 0)
        throw conflict('Seul un article publié peut être à la une', 'UNE_IMPOSSIBLE');
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: input.featured ? 'article.une' : 'article.retirer_une',
          entityType: 'Article',
          entityId: id,
          details: { rang: input.rank },
        },
        tx,
      );
    });
    // Le bandeau « À LA UNE » du site change.
    this.revalidation.notify(['articles']);
    // Article à jour.
    return this.getAdmin(actor, id);
  }

  // Suppression logique.
  async remove(actor: AuthenticatedActor, id: string): Promise<void> {
    // On charge l’article en vérifiant les droits.
    await this.load(actor, id);
    // Une transaction : tout passe ou rien ne passe.
    await this.prisma.transaction(async (tx) => {
      // L'article quitte aussi la une.
      await tx.article.update({
        where: { id },
        data: { deletedAt: new Date(), isFeatured: false, version: { increment: 1 } },
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        { action: 'article.supprimer', entityType: 'Article', entityId: id },
        tx,
      );
    });
    // Un article supprimé disparaît aussi du site, s'il y était.
    this.revalidation.notify(['articles']);
  }

  // Publie les articles planifiés arrivés à échéance. Idempotent et sûr avec plusieurs instances.
  async publishDue(now = new Date()): Promise<number> {
    // Une seule transaction : publication et trace sont indissociables.
    const count = await this.prisma.transaction(async (tx) => {
      // La condition sur le statut garantit qu'un article n'est publié qu'une fois.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE articles
        SET status = 'PUBLIE',
            published_at = COALESCE(published_at, scheduled_at),
            scheduled_at = NULL,
            version = version + 1,
            updated_at = ${now}
        WHERE status = 'PLANIFIE' AND scheduled_at <= ${now} AND deleted_at IS NULL
        RETURNING id
      `;
      // Trace de chaque publication automatique.
      for (const row of rows)
        await this.audit.record(
          {
            action: 'article.publication_automatique',
            entityType: 'Article',
            entityId: row.id,
            actorId: null,
          },
          tx,
        );
      // Nombre d'articles publiés.
      return rows.length;
    });
    // Au moins un article vient d'apparaître : le site rafraîchit ses pages.
    if (count > 0) this.revalidation.notify(['articles']);
    // Nombre d'articles publiés.
    return count;
  }
}
