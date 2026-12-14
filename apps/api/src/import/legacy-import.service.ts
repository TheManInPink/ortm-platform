// Import des articles de l'ancien site ortm.ml.
// Pour chaque article du fichier d'export, le service prépare d'abord un plan (adresse, rubriques,
// région, illustration), puis, hors mode --dry-run, il crée l'article publié et la redirection
// 301 de l'ancienne adresse vers la nouvelle, dans une seule transaction. Une erreur sur un
// article est notée dans le journal et n'arrête pas les autres. Relancer l'import ne crée pas de
// doublon : une ancienne adresse déjà redirigée est sautée.

// Nom d'un fichier dans une adresse.
import { basename } from 'node:path';
// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Outils du domaine.
import { isSitePath, redirectSchema, slugify } from '@ortm/domain';
// Assainissement.
import { cleanHtml, cleanText } from '../common/html.js';
// Services techniques.
import { AuditService } from '../infra/audit.service.js';
import { PrismaService } from '../infra/prisma.service.js';
import { RevalidationService } from '../infra/revalidation.service.js';
// Médias et redirections.
import { MediaService } from '../modules/media/media.service.js';
import { SiteService } from '../modules/site/site.service.js';
// Format du fichier d'export.
import {
  legacyArticleSchema,
  legacyExportSchema,
  legacyPath,
  legacyRedirectSchema,
  zodMessage,
  type LegacyArticle,
} from './legacy-format.js';

// Taille maximale d'une illustration téléchargée (la même limite qu'au téléversement).
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// Délai maximal d'un téléchargement.
const DOWNLOAD_TIMEOUT_MS = 30_000;
// Longueurs du nouveau site.
const TITLE_MAX = 180;
const EXCERPT_MAX = 400;

// Ligne du journal des erreurs (fichier JSON Lines).
export interface JournalEntry {
  // Gravité : une erreur empêche l'import de l'élément, un avertissement non.
  niveau: 'erreur' | 'avertissement';
  // Élément concerné (ancienne adresse, ou position dans le fichier).
  element: string;
  // Étape : validation, adresse, image, enregistrement...
  etape: string;
  // Explication.
  message: string;
}

// Réglages d'un passage.
export interface ImportOptions {
  // Vrai : on affiche ce qui serait fait, sans rien écrire ni télécharger.
  dryRun: boolean;
  // Compte auteur des articles importés (obligatoire hors --dry-run).
  authorId: string | null;
  // Domaines autorisés pour les illustrations (et leurs sous-domaines).
  imageHosts: string[];
  // Faux : les illustrations ne sont pas téléchargées.
  withImages: boolean;
  // Nombre maximal d'articles traités (essai sur un échantillon).
  limit: number | null;
  // Affichage d'une ligne de progression.
  log: (line: string) => void;
  // Ajout d'une ligne au journal des erreurs.
  journal: (entry: JournalEntry) => void;
}

// Bilan d'un passage.
export interface ImportReport {
  articles: { created: number; skipped: number; failed: number };
  redirects: { created: number; skipped: number; failed: number };
  images: { downloaded: number; failed: number };
  warnings: number;
}

// Plan d'un article, calculé avant toute écriture.
interface ArticlePlan {
  article: LegacyArticle;
  fromPath: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  categoryIds: string[];
  regionId: string | null;
}

// Clé de comparaison d'un nom de rubrique ou de région : sans accents ni majuscules.
const keyOf = (value: string) => slugify(value);

// Message d'une erreur quelconque.
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Vrai si l'hôte est un des domaines permis, ou un de leurs sous-domaines.
export function isAllowedHost(hostname: string, hosts: string[]): boolean {
  return hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

// Chapeau tiré du début du texte, coupé sur un mot.
export function excerptFrom(html: string): string {
  // Texte sans balises, espaces réduits.
  const textOnly = cleanText(html).replace(/\s+/g, ' ').trim();
  if (textOnly.length <= EXCERPT_MAX) return textOnly;
  // Coupe au dernier espace avant la limite, avec des points de suspension.
  const cut = textOnly.slice(0, EXCERPT_MAX - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length)}…`;
}

// Service d'import.
@Injectable()
export class LegacyImportService {
  // Services injectés par NestJS.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly site: SiteService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Lance un passage complet sur le contenu d'un fichier d'export (déjà lu en JSON).
  async run(source: unknown, options: ImportOptions): Promise<ImportReport> {
    // Bilan.
    const report: ImportReport = {
      articles: { created: 0, skipped: 0, failed: 0 },
      redirects: { created: 0, skipped: 0, failed: 0 },
      images: { downloaded: 0, failed: 0 },
      warnings: 0,
    };
    // Avertissement : noté dans le journal et compté.
    const warn = (element: string, etape: string, message: string) => {
      report.warnings += 1;
      options.journal({ niveau: 'avertissement', element, etape, message });
    };
    // Erreur : notée dans le journal et affichée.
    const fail = (element: string, etape: string, message: string) => {
      options.journal({ niveau: 'erreur', element, etape, message });
      options.log(`  [erreur] ${element} : ${message}`);
    };
    // Hors --dry-run, un auteur est obligatoire.
    if (!options.dryRun && !options.authorId)
      throw new Error('Indiquez le compte auteur des articles avec --auteur');
    // Enveloppe du fichier : sans elle, rien n'est possible.
    const envelope = legacyExportSchema.safeParse(source);
    if (!envelope.success)
      throw new Error(`Fichier d'export invalide : ${zodMessage(envelope.error)}`);
    // Rubriques et régions du nouveau site, par nom et par identifiant d'URL.
    const categories = new Map<string, string>();
    for (const row of await this.prisma.client.category.findMany({ where: { isActive: true } })) {
      categories.set(keyOf(row.name), row.id);
      categories.set(row.slug, row.id);
    }
    const regions = new Map<string, string>();
    for (const row of await this.prisma.client.region.findMany()) {
      regions.set(keyOf(row.name), row.id);
      regions.set(row.slug, row.id);
    }
    // Identifiants d'URL et anciennes adresses déjà prévus dans ce passage.
    const plannedSlugs = new Set<string>();
    const plannedPaths = new Set<string>();
    // Articles, dans la limite demandée.
    const items = options.limit
      ? envelope.data.articles.slice(0, options.limit)
      : envelope.data.articles;
    options.log(`Articles à traiter : ${items.length}`);
    for (const [index, raw] of items.entries()) {
      // Nom de l'élément dans le journal, avant même de savoir s'il est valide.
      const fallback = `articles[${index}]`;
      // Validation de l'article.
      const parsed = legacyArticleSchema.safeParse(raw);
      if (!parsed.success) {
        report.articles.failed += 1;
        fail(fallback, 'validation', zodMessage(parsed.error));
        continue;
      }
      // Plan de l'article, ou raison de le sauter.
      const plan = await this.planArticle(parsed.data, {
        categories,
        regions,
        plannedSlugs,
        plannedPaths,
        warn,
      });
      if ('skip' in plan) {
        if (plan.error) {
          report.articles.failed += 1;
          fail(plan.element, 'adresse', plan.skip);
        } else {
          report.articles.skipped += 1;
          options.log(`  [ignoré] ${plan.element} : ${plan.skip}`);
        }
        continue;
      }
      // Ce qui va être fait.
      const extras = [
        parsed.data.image ? (options.withImages ? 'illustration' : 'illustration ignorée') : null,
        plan.categoryIds.length > 0 ? `${plan.categoryIds.length} rubrique(s)` : null,
        plan.regionId ? 'région' : null,
      ].filter(Boolean);
      options.log(
        `  [${options.dryRun ? 'à créer' : 'création'}] « ${plan.title} » : ${plan.fromPath} → /articles/${plan.slug}${extras.length ? ` (${extras.join(', ')})` : ''}`,
      );
      // Mode --dry-run : on s'arrête au plan, en signalant une illustration hors des domaines
      // permis (le vrai passage la refuserait).
      if (options.dryRun) {
        const image = parsed.data.image;
        if (
          image &&
          options.withImages &&
          !isAllowedHost(new URL(image.url).hostname, options.imageHosts)
        )
          warn(plan.fromPath, 'image', `Domaine non autorisé : ${new URL(image.url).hostname}`);
        report.articles.created += 1;
        report.redirects.created += 1;
        continue;
      }
      // Écriture réelle.
      const ok = await this.createArticle(plan, options, report, warn, fail);
      if (ok) {
        report.articles.created += 1;
        report.redirects.created += 1;
      } else report.articles.failed += 1;
    }
    // Redirections en plus (pages de rubriques, pages fixes...).
    for (const [index, raw] of envelope.data.redirects.entries())
      await this.importRedirect(raw, `redirects[${index}]`, options, report, fail);
    // Le site rafraîchit ses listes d'articles une seule fois, à la fin.
    if (!options.dryRun && report.articles.created > 0) await this.revalidation.send(['articles']);
    // Bilan.
    return report;
  }

  // Calcule le plan d'un article, ou dit pourquoi il est sauté.
  private async planArticle(
    article: LegacyArticle,
    context: {
      categories: Map<string, string>;
      regions: Map<string, string>;
      plannedSlugs: Set<string>;
      plannedPaths: Set<string>;
      warn: (element: string, etape: string, message: string) => void;
    },
  ): Promise<ArticlePlan | { skip: string; element: string; error: boolean }> {
    // Ancienne adresse, telle que le navigateur la demandera.
    const fromPath = legacyPath(article.url);
    // Adresse trop longue pour la table des redirections.
    if (fromPath.length > 300)
      return {
        skip: 'Ancienne adresse trop longue (300 caractères au plus)',
        element: article.url,
        error: true,
      };
    // L'accueil avec des paramètres (« /?p=12 ») est une page du nouveau site : le site ne
    // cherche pas de redirection pour lui. Il faut l'adresse lisible de l'article dans l'export.
    if (fromPath.startsWith('/?'))
      return {
        skip: 'Adresse de la forme « /?p=12 » : donnez l’adresse lisible de l’article dans l’export',
        element: fromPath,
        error: true,
      };
    // Adresse qui est déjà une page du nouveau site : elle ne serait jamais redirigée.
    if (isSitePath(fromPath))
      return {
        skip: 'Cette adresse est déjà une page du nouveau site',
        element: fromPath,
        error: true,
      };
    // Deux fois la même adresse dans le fichier.
    if (context.plannedPaths.has(fromPath))
      return { skip: 'Adresse en double dans le fichier', element: fromPath, error: false };
    // Déjà importé (ou déjà redirigé à la main) : rien à refaire.
    const existing = await this.prisma.client.redirect.findUnique({ where: { fromPath } });
    if (existing)
      return { skip: `déjà redirigé vers ${existing.toPath}`, element: fromPath, error: false };
    context.plannedPaths.add(fromPath);
    // Titre, coupé à la limite du nouveau site.
    const fullTitle = cleanText(article.title);
    if (!fullTitle) return { skip: 'Titre vide après nettoyage', element: fromPath, error: true };
    const title =
      fullTitle.length > TITLE_MAX ? `${fullTitle.slice(0, TITLE_MAX - 1)}…` : fullTitle;
    if (title !== fullTitle) context.warn(fromPath, 'titre', 'Titre coupé à 180 caractères');
    // Corps assaini comme une saisie du back-office, et chapeau.
    const body = cleanHtml(article.html);
    const excerpt = article.excerpt
      ? cleanText(article.excerpt).slice(0, EXCERPT_MAX)
      : excerptFrom(body);
    // Rubriques connues ; les autres sont signalées.
    const categoryIds: string[] = [];
    for (const name of article.categories) {
      const id = context.categories.get(keyOf(name));
      if (id && !categoryIds.includes(id)) categoryIds.push(id);
      else if (!id) context.warn(fromPath, 'rubrique', `Rubrique inconnue : ${name}`);
    }
    // Le nouveau site accepte cinq rubriques au plus.
    if (categoryIds.length > 5) {
      context.warn(
        fromPath,
        'rubrique',
        'Plus de cinq rubriques : seules les cinq premières sont gardées',
      );
      categoryIds.length = 5;
    }
    // Région connue, sinon signalée.
    const regionId = article.region ? (context.regions.get(keyOf(article.region)) ?? null) : null;
    if (article.region && !regionId)
      context.warn(fromPath, 'region', `Région inconnue : ${article.region}`);
    // Identifiant d'URL : celui de l'ancienne adresse s'il est lisible, sinon tiré du titre.
    const segment = basename(new URL(fromPath, 'https://x.invalid').pathname);
    const fromSegment = slugify(decodeURIComponent(segment));
    const base = (/[a-z]/.test(fromSegment) ? fromSegment : slugify(title)) || 'article';
    // Libre en base et dans ce passage ; sinon -2, -3...
    let slug = base;
    for (let rank = 2; context.plannedSlugs.has(slug) || (await this.slugTaken(slug)); rank += 1)
      slug = `${base.slice(0, 85)}-${rank}`;
    context.plannedSlugs.add(slug);
    // Plan complet.
    return { article, fromPath, slug, title, excerpt, body, categoryIds, regionId };
  }

  // Vrai si un article utilise déjà cet identifiant d'URL.
  private async slugTaken(slug: string): Promise<boolean> {
    return (await this.prisma.client.article.count({ where: { slug } })) > 0;
  }

  // Crée l'article publié, sa première version et sa redirection.
  private async createArticle(
    plan: ArticlePlan,
    options: ImportOptions,
    report: ImportReport,
    warn: (element: string, etape: string, message: string) => void,
    fail: (element: string, etape: string, message: string) => void,
  ): Promise<boolean> {
    // Auteur, vérifié par run().
    const authorId = options.authorId as string;
    // Illustration, si demandée : un échec n'empêche pas l'article.
    let heroId: string | null = null;
    if (plan.article.image && options.withImages) {
      try {
        heroId = await this.importImage(plan, authorId, options.imageHosts);
        report.images.downloaded += 1;
      } catch (error) {
        report.images.failed += 1;
        warn(plan.fromPath, 'image', `Illustration non importée : ${messageOf(error)}`);
      }
    }
    // Date de publication d'origine.
    const publishedAt = new Date(plan.article.publishedAt);
    try {
      await this.prisma.transaction(async (tx) => {
        // Article publié, avec sa première version.
        const created = await tx.article.create({
          data: {
            slug: plan.slug,
            title: plan.title,
            excerpt: plan.excerpt,
            body: plan.body,
            status: 'PUBLIE',
            publishedAt,
            createdAt: publishedAt,
            authorId,
            byline: plan.article.byline ? cleanText(plan.article.byline) || null : null,
            heroId,
            regionId: plan.regionId,
            categories: { create: plan.categoryIds.map((categoryId) => ({ categoryId })) },
            revisions: {
              create: {
                title: plan.title,
                excerpt: plan.excerpt,
                body: plan.body,
                version: 1,
                editorId: authorId,
              },
            },
          },
        });
        // Ancienne adresse vers la nouvelle page, en 301.
        await tx.redirect.create({
          data: { fromPath: plan.fromPath, toPath: `/articles/${plan.slug}`, permanent: true },
        });
        // Trace dans le journal d'audit, au nom de la tâche d'import.
        await this.audit.record(
          {
            action: 'article.importer',
            entityType: 'Article',
            entityId: created.id,
            details: { ancienneAdresse: plan.fromPath },
            actorId: null,
          },
          tx,
        );
      });
      return true;
    } catch (error) {
      // L'illustration déjà enregistrée ne sert plus : on la retire.
      if (heroId)
        await this.prisma.client.mediaAsset
          .update({ where: { id: heroId }, data: { deletedAt: new Date() } })
          .catch(() => undefined);
      fail(plan.fromPath, 'enregistrement', messageOf(error));
      return false;
    }
  }

  // Télécharge l'illustration et la fait passer par le même traitement qu'un téléversement
  // (vérification du type, redimensionnement, métadonnées GPS effacées).
  private async importImage(plan: ArticlePlan, authorId: string, hosts: string[]): Promise<string> {
    // Adresse vérifiée par le schéma.
    const image = plan.article.image as NonNullable<LegacyArticle['image']>;
    const url = new URL(image.url);
    // Seulement depuis l'ancien site : le script ne va pas chercher n'importe quelle adresse.
    if (!isAllowedHost(url.hostname, hosts))
      throw new Error(`Domaine non autorisé : ${url.hostname} (option --domaine-images)`);
    // Contenu, borné en taille et en durée.
    const buffer = await this.download(url, hosts);
    // Nom d'origine : dernier morceau de l'adresse.
    const originalName = decodeURIComponent(basename(url.pathname)) || 'illustration';
    // Même chemin qu'un téléversement du back-office.
    const asset = await this.media.ingest(
      authorId,
      { buffer, originalName },
      {
        altText: cleanText(image.alt ?? '') || plan.title,
        credit: cleanText(image.credit ?? ''),
        visibility: 'PUBLIC',
      },
    );
    return asset.id;
  }

  // Téléchargement borné d'une illustration.
  private async download(url: URL, hosts: string[]): Promise<Buffer> {
    // Requête avec délai maximal ; les redirections sont suivies.
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      headers: { 'user-agent': 'ortm-import/1.0' },
    });
    // Une redirection ne doit pas sortir des domaines permis.
    if (!isAllowedHost(new URL(response.url).hostname, hosts))
      throw new Error('Redirection vers un domaine non autorisé');
    if (!response.ok || !response.body) throw new Error(`Réponse HTTP ${response.status}`);
    // Taille annoncée trop grande : inutile de télécharger.
    if (Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES)
      throw new Error('Image de plus de 8 Mio');
    // Lecture par morceaux, arrêtée dès que la limite est dépassée.
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error('Image de plus de 8 Mio');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  // Redirection en plus, enregistrée avec les mêmes contrôles que dans le back-office.
  private async importRedirect(
    raw: unknown,
    fallback: string,
    options: ImportOptions,
    report: ImportReport,
    fail: (element: string, etape: string, message: string) => void,
  ): Promise<void> {
    // Forme de l'élément.
    const parsed = legacyRedirectSchema.safeParse(raw);
    if (!parsed.success) {
      report.redirects.failed += 1;
      fail(fallback, 'validation', zodMessage(parsed.error));
      return;
    }
    // Mêmes règles que le formulaire du back-office (adresse du nouveau site refusée...).
    const rule = redirectSchema.safeParse({
      fromPath: legacyPath(parsed.data.from),
      toPath: parsed.data.to,
      permanent: true,
    });
    if (!rule.success) {
      report.redirects.failed += 1;
      fail(parsed.data.from, 'redirection', zodMessage(rule.error));
      return;
    }
    // Déjà enregistrée à l'identique.
    const existing = await this.prisma.client.redirect.findUnique({
      where: { fromPath: rule.data.fromPath },
    });
    if (existing?.toPath === rule.data.toPath) {
      report.redirects.skipped += 1;
      options.log(`  [ignoré] ${rule.data.fromPath} : redirection déjà enregistrée`);
      return;
    }
    options.log(
      `  [${options.dryRun ? 'à créer' : 'création'}] redirection ${rule.data.fromPath} → ${rule.data.toPath}`,
    );
    if (options.dryRun) {
      report.redirects.created += 1;
      return;
    }
    try {
      // Contrôle des boucles et trace dans l'audit, comme dans le back-office.
      await this.site.saveRedirect(rule.data);
      report.redirects.created += 1;
    } catch (error) {
      report.redirects.failed += 1;
      fail(rule.data.fromPath, 'redirection', messageOf(error));
    }
  }
}
