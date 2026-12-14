// Services du site : page d'accueil, lettre d'information, redirections et consultation de l'audit.

// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Types et outils du domaine.
import { editorialDay, type AuditQuery, type Pagination } from '@ortm/domain';
// Empreintes et jetons.
import { randomToken, sha256 } from '../../common/crypto.js';
// Erreurs.
import { badRequest, notFound } from '../../common/errors.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
// Services métier.
import { ArticlesService } from '../articles/articles.service.js';
import { BroadcastService } from '../broadcast/broadcast.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { InstitutionService } from '../institution/institution.service.js';
import { LivesService } from '../lives/lives.service.js';
import { SettingsService } from '../settings/settings.service.js';
// Jeton de désinscription calculé.
import { unsubscribeToken as computeUnsubscribeToken } from '../newsletter/unsubscribe-token.js';

// Validité d'une confirmation d'abonnement : 48 heures.
const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;

// Première page d'une certaine taille.
const first = (pageSize: number): Pagination => ({ page: 1, pageSize });

// Service du site.
@Injectable()
export class SiteService {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly articles: ArticlesService,
    private readonly broadcast: BroadcastService,
    private readonly catalog: CatalogService,
    private readonly institution: InstitutionService,
    private readonly lives: LivesService,
    private readonly settings: SettingsService,
  ) {}

  // Données agrégées de la page d'accueil : un seul appel sur réseau lent.
  async home() {
    // Jour éditorial à Bamako.
    const today = editorialDay(new Date());
    // Lectures parallèles.
    const [
      settings,
      channels,
      categories,
      headline,
      latest,
      liveNow,
      replays,
      todayNewscasts,
      recentNewscasts,
      communiques,
      tenders,
      programs,
    ] = await Promise.all([
      this.settings.publicSettings(),
      this.catalog.channels(),
      this.catalog.categories(),
      this.articles.listPublic({ ...first(10), featured: true, sort: 'recent' }),
      this.articles.listPublic({ ...first(12), sort: 'recent' }),
      this.lives.current(),
      this.lives.replays({ ...first(6), sort: 'recent' }),
      this.broadcast.newscasts({ ...first(6), date: today, sort: 'recent' }),
      this.broadcast.newscasts({ ...first(6), sort: 'recent' }),
      this.institution.communiques({ ...first(4), sort: 'recent' }),
      this.institution.documents({ ...first(4), type: 'APPEL_OFFRES', sort: 'recent' }),
      this.broadcast.programs({ ...first(24), sort: 'ordre' }),
    ]);
    // Bandeau « À LA UNE » : articles prioritaires, complétés par les plus récents.
    const ticker = [
      ...headline.items,
      ...latest.items.filter((article) => !headline.items.some((item) => item.id === article.id)),
    ].slice(0, 10);
    // On retourne ce qu’on a obtenu.
    return {
      generatedAt: new Date(),
      today,
      settings,
      channels,
      categories,
      ticker,
      // Héros : directs réels, puis journaux du jour, puis articles vedettes.
      hero: [
        ...liveNow.map((live) => ({ kind: 'DIRECT' as const, live })),
        ...todayNewscasts.items.map((newscast) => ({ kind: 'JOURNAL' as const, newscast })),
        ...ticker.slice(0, 5).map((article) => ({ kind: 'ARTICLE' as const, article })),
      ].slice(0, 8),
      latestArticles: latest.items,
      liveNow,
      replays: replays.items,
      newscasts: recentNewscasts.items,
      communiques: communiques.items,
      tenders: tenders.items,
      programs: programs.items,
    };
  }

  // Lettre d'information

  // Inscription avec double consentement ; la réponse ne révèle jamais si l'adresse est connue.
  async subscribe(input: { email: string; website?: string | undefined }): Promise<void> {
    // Piège à robots rempli : on fait semblant d'accepter.
    if (input.website) return;
    // Abonné existant.
    const existing = await this.prisma.client.newsletterSubscriber.findUnique({
      where: { email: input.email },
    });
    // Déjà confirmé : rien à envoyer.
    if (existing?.status === 'CONFIRME') return;
    // Demande récente : évite d'inonder la boîte d'un tiers.
    if (
      existing?.status === 'EN_ATTENTE' &&
      existing.consentAt.getTime() > Date.now() - 10 * 60_000
    )
      return;
    // Jeton de confirmation, tiré au hasard et à usage unique.
    const confirmToken = randomToken();
    // Jeton de désinscription, calculé : chaque numéro de la lettre redonne le même.
    const unsubscribeToken = computeUnsubscribeToken(this.env.ENCRYPTION_KEY, input.email);
    // Données communes : seules les empreintes sont conservées.
    const data = {
      status: 'EN_ATTENTE' as const,
      confirmHash: sha256(confirmToken),
      confirmExpires: new Date(Date.now() + CONFIRM_TTL_MS),
      unsubscribeHash: sha256(unsubscribeToken),
      consentAt: new Date(),
      unsubscribedAt: null,
    };
    // Écriture en base.
    await this.prisma.client.newsletterSubscriber.upsert({
      where: { email: input.email },
      create: { email: input.email, ...data },
      update: data,
    });
    // Envoi non attendu : temps de réponse constant.
    void this.mail.send({
      to: input.email,
      subject: 'ORTM — Confirmez votre inscription',
      text: `Bonjour,\n\nConfirmez votre inscription à la lettre d'information de l'ORTM (lien valable 48 heures) :\n${this.env.PUBLIC_WEB_URL}/newsletter/confirmation#token=${confirmToken}\n\nPour vous désinscrire à tout moment :\n${this.env.PUBLIC_WEB_URL}/newsletter/desinscription#token=${unsubscribeToken}\n\nSi vous n'avez rien demandé, ignorez ce message.`,
    });
  }

  // Confirme une inscription.
  async confirm(token: string): Promise<void> {
    // Confirmation atomique et non expirée.
    const { count } = await this.prisma.client.newsletterSubscriber.updateMany({
      where: {
        confirmHash: sha256(token),
        status: 'EN_ATTENTE',
        confirmExpires: { gt: new Date() },
      },
      data: {
        status: 'CONFIRME',
        confirmedAt: new Date(),
        confirmHash: null,
        confirmExpires: null,
      },
    });
    // Lien inconnu, utilisé ou expiré.
    if (count === 0) throw badRequest('Lien invalide ou expiré', 'LIEN_INVALIDE');
  }

  // Désinscrit une adresse.
  async unsubscribe(token: string): Promise<void> {
    // Répétable sans erreur.
    await this.prisma.client.newsletterSubscriber.updateMany({
      where: { unsubscribeHash: sha256(token), status: { not: 'DESINSCRIT' } },
      data: {
        status: 'DESINSCRIT',
        unsubscribedAt: new Date(),
        confirmHash: null,
        confirmExpires: null,
      },
    });
  }

  // Liste des abonnés.
  async subscribers(query: Pagination) {
    // La page demandée et le nombre total.
    const [items, total] = await Promise.all([
      this.prisma.client.newsletterSubscriber.findMany({
        orderBy: { consentAt: 'desc' },
        select: { id: true, email: true, status: true, consentAt: true, confirmedAt: true },
        ...pageArgs(query),
      }),
      this.prisma.client.newsletterSubscriber.count(),
    ]);
    // On renvoie la page.
    return toPage(items, total, query);
  }

  // Redirections

  // Recherche la redirection d'une ancienne adresse.
  async resolveRedirect(path: string) {
    // Recherche exacte.
    const redirect = await this.prisma.client.redirect.findUnique({
      where: { fromPath: path },
    });
    // Aucune.
    if (!redirect) throw notFound('Aucune redirection');
    // Destination interne.
    return { toPath: redirect.toPath, statusCode: redirect.permanent ? 301 : 302 };
  }

  // Liste des redirections.
  async redirects(query: Pagination) {
    // On lit la page et le total en même temps.
    const [items, total] = await Promise.all([
      this.prisma.client.redirect.findMany({
        orderBy: { fromPath: 'asc' },
        ...pageArgs(query),
      }),
      this.prisma.client.redirect.count(),
    ]);
    // Page de résultats.
    return toPage(items, total, query);
  }

  // Enregistre une redirection sans créer de boucle.
  async saveRedirect(input: { fromPath: string; toPath: string; permanent: boolean }) {
    // Boucle directe ou indirecte.
    const seen = new Set([input.fromPath]);
    // Suit la chaîne à partir de la destination.
    for (let path: string | undefined = input.toPath; path;) {
      // Retour à un chemin déjà vu.
      if (seen.has(path)) throw badRequest('Cette redirection crée une boucle', 'BOUCLE');
      // Mémorise.
      seen.add(path);
      // Étape suivante.
      const next: { toPath: string } | null = await this.prisma.client.redirect.findUnique({
        where: { fromPath: path },
        select: { toPath: true },
      });
      // Fin de chaîne si aucune.
      path = next?.toPath;
    }
    // On écrit en base.
    const redirect = await this.prisma.client.redirect.upsert({
      where: { fromPath: input.fromPath },
      create: input,
      update: { toPath: input.toPath, permanent: input.permanent },
    });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'redirection.enregistrer',
      entityType: 'Redirect',
      entityId: redirect.id,
      details: { de: input.fromPath, vers: input.toPath },
    });
    // On retourne ce qu’on a obtenu.
    return redirect;
  }

  // Supprime une redirection.
  async removeRedirect(id: string): Promise<void> {
    // On supprime.
    await this.prisma.client.redirect.delete({ where: { id } });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'redirection.supprimer',
      entityType: 'Redirect',
      entityId: id,
    });
  }

  // Journal d'audit

  // Consultation filtrée.
  async auditLogs(query: AuditQuery) {
    // Les filtres de la recherche.
    const where = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.auditLog.findMany({
        where,
        orderBy: { id: 'desc' },
        include: { actor: { select: { displayName: true } } },
        ...pageArgs(query),
      }),
      this.prisma.client.auditLog.count({ where }),
    ]);
    // Le numéro est converti en texte : JSON ne connaît pas les grands entiers.
    return toPage(
      rows.map((row) => ({ ...row, id: row.id.toString() })),
      total,
      query,
    );
  }
}
