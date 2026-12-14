// Directs : planification, diffusion, fin et replay OBLIGATOIRE sur le site.

// Outils NestJS.
import { Inject, Injectable, Logger } from '@nestjs/common';
// Règles et types du domaine.
import {
  can,
  canLiveTransition,
  isNearArchiveLimit,
  PUBLIC_LIVE_STATUSES,
  REPLAY_STATUSES,
  slugify,
  type CreateLiveInput,
  type LiveQuery,
  type LiveStatus,
} from '@ortm/domain';
// Types Prisma.
import type { LiveEvent, Prisma } from '@ortm/database';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Suffixe aléatoire.
import { randomSuffix } from '../../common/crypto.js';
// Erreurs.
import { badRequest, conflict, forbidden, notFound } from '../../common/errors.js';
// Assainissement.
import { cleanText } from '../../common/html.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RevalidationService } from '../../infra/revalidation.service.js';
// Médias.
import { MediaService } from '../media/media.service.js';
// Fournisseur.
import { LIVE_PROVIDER, type BroadcastRef, type LiveProvider } from './live-provider.js';

// Relations d'affichage.
const INCLUDE = {
  channel: { select: { name: true, slug: true } },
  thumbnail: true,
} satisfies Prisma.LiveEventInclude;

// Direct chargé.
type LiveRow = Prisma.LiveEventGetPayload<{ include: typeof INCLUDE }>;

// Une minute.
const MINUTE = 60_000;

// Service des directs.
@Injectable()
export class LivesService {
  // Journal technique.
  private readonly logger = new Logger('Directs');

  // Services injectés par NestJS.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    @Inject(LIVE_PROVIDER) private readonly provider: LiveProvider,
    private readonly revalidation: RevalidationService,
  ) {}

  // Représentation publique : aucun identifiant de flux ni clé.
  private toPublic(row: LiveRow) {
    // Le lecteur n'existe que lorsqu'il y a quelque chose à lire.
    const playable = row.status === 'EN_DIRECT' || row.status === 'REPLAY_DISPONIBLE';
    // Seulement les champs publics.
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      status: row.status,
      isLive: row.status === 'EN_DIRECT',
      channel: row.channel,
      thumbnail: this.media.image(row.thumbnail),
      scheduledStartAt: row.scheduledStartAt,
      startedAt: row.startedAt,
      endedAt: row.endedAt,
      // Lecteur YouTube sans cookie de suivi.
      player:
        playable && row.externalId
          ? {
              kind: 'YOUTUBE',
              videoId: row.externalId,
              url: `https://www.youtube-nocookie.com/embed/${row.externalId}`,
            }
          : null,
      // Message à afficher quand le lecteur n'est pas disponible.
      notice:
        row.status === 'TERMINE'
          ? 'Le replay est en cours de préparation.'
          : row.status === 'REPLAY_INDISPONIBLE'
            ? 'Le replay est momentanément indisponible.'
            : row.status === 'PLANIFIE'
              ? 'Le direct n’a pas encore commencé.'
              : null,
    };
  }

  // Représentation du back-office.
  private toAdmin(row: LiveRow) {
    // Informations de suivi.
    return {
      ...this.toPublic(row),
      externalId: row.externalId,
      createdById: row.createdById,
      replayReadyAt: row.replayReadyAt,
      checkedAt: row.checkedAt,
      lastError: row.lastError,
    };
  }

  // Consultation publique

  // Liste paginée commune.
  private async page(where: Prisma.LiveEventWhereInput, query: LiveQuery) {
    // Filtre par chaîne.
    const filter: Prisma.LiveEventWhereInput = {
      AND: [where, query.channel ? { channel: { slug: query.channel } } : {}],
    };
    // On lit la page et le total en même temps.
    const [rows, total] = await Promise.all([
      this.prisma.client.liveEvent.findMany({
        where: filter,
        // Plus récents d'abord par défaut.
        orderBy: { scheduledStartAt: query.sort === 'ancien' ? 'asc' : 'desc' },
        include: INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.liveEvent.count({ where: filter }),
    ]);
    // On renvoie la page.
    return toPage(
      rows.map((row) => this.toPublic(row)),
      total,
      query,
    );
  }

  // Directs en cours.
  async current() {
    // On lit.
    const rows = await this.prisma.client.liveEvent.findMany({
      where: { status: 'EN_DIRECT' },
      orderBy: { startedAt: 'desc' },
      include: INCLUDE,
    });
    // Forme renvoyée au client.
    return rows.map((row) => this.toPublic(row));
  }

  // Directs en cours et annoncés.
  upcoming(query: LiveQuery) {
    // On réutilise la méthode commune.
    return this.page(
      {
        OR: [
          { status: 'EN_DIRECT' },
          // Une annonce oubliée disparaît 12 heures après l'heure prévue.
          {
            status: 'PLANIFIE',
            scheduledStartAt: { gte: new Date(Date.now() - 12 * 60 * MINUTE) },
          },
        ],
      },
      query,
    );
  }

  // Replays : un direct y figure dès sa fin.
  replays(query: LiveQuery) {
    // On réutilise la méthode commune.
    return this.page({ status: { in: [...REPLAY_STATUSES] } }, query);
  }

  // Page d'un direct : la même adresse sert avant, pendant et après.
  async getPublic(slug: string) {
    // Recherche limitée aux statuts publics.
    const row = await this.prisma.client.liveEvent.findFirst({
      where: { slug, status: { in: [...PUBLIC_LIVE_STATUSES] } },
      include: INCLUDE,
    });
    // Rien trouvé.
    if (!row) throw notFound('Direct introuvable');
    // On renvoie la version à afficher.
    return this.toPublic(row);
  }

  // Régie (back-office)

  // Liste de régie : ses directs, ou tous avec le droit de gestion.
  async listAdmin(actor: AuthenticatedActor, query: LiveQuery) {
    // Filtre de propriété.
    const where: Prisma.LiveEventWhereInput = can(actor, 'live:manage')
      ? {}
      : { createdById: actor.id };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.liveEvent.findMany({
        where,
        orderBy: { scheduledStartAt: 'desc' },
        include: INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.liveEvent.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toAdmin(row)),
      total,
      query,
    );
  }

  // Planifie un direct et le crée chez le fournisseur.
  async create(actor: AuthenticatedActor, input: CreateLiveInput) {
    // Vignette valide.
    await this.media.assertPublicImage(input.thumbnailId);
    // Début prévu.
    const scheduledStartAt = new Date(input.scheduledStartAt);
    // Tolérance de cinq minutes pour un direct immédiat.
    if (scheduledStartAt.getTime() < Date.now() - 5 * MINUTE)
      throw badRequest('La date de début est passée', 'DATE_PASSEE', [
        { field: 'scheduledStartAt', message: 'Choisissez une date future' },
      ]);
    // YouTube interdit les chevrons dans les titres et descriptions.
    const title = cleanText(input.title).replace(/[<>]/g, '');
    // Description.
    const description = cleanText(input.description).replace(/[<>]/g, '');
    // Titre vide après assainissement.
    if (!title) throw badRequest('Titre invalide', 'TITRE_INVALIDE');
    // YouTube refuse une date passée, même de quelques secondes.
    const providerStart = new Date(Math.max(scheduledStartAt.getTime(), Date.now() + MINUTE));
    // Création chez le fournisseur.
    const ref = await this.provider.create({
      title,
      description,
      scheduledStartAt: providerStart,
    });
    // On enregistre.
    const row = await this.prisma.transaction(async (tx) => {
      // Direct.
      const live = await tx.liveEvent.create({
        data: {
          title,
          description,
          slug: `${slugify(title, 80) || 'direct'}-${randomSuffix()}`,
          scheduledStartAt,
          channelId: input.channelId,
          thumbnailId: input.thumbnailId,
          externalId: ref.externalId,
          externalStreamId: ref.streamId,
          createdById: actor.id,
        },
        include: INCLUDE,
      });
      // On note l’action dans l’audit.
      await this.audit.record(
        { action: 'direct.planifier', entityType: 'LiveEvent', entityId: live.id },
        tx,
      );
      // Direct créé.
      return live;
    });
    // L'annonce apparaît dans la page des directs du site.
    this.revalidation.notify(['directs']);
    // Forme renvoyée au client.
    return this.toAdmin(row);
  }

  // Un direct de la régie, avec les mêmes droits que pour l'opérer : le sien, ou tous avec le
  // droit de gestion. La régie relit cette fiche régulièrement pour suivre son état.
  async getAdmin(actor: AuthenticatedActor, id: string) {
    // Contrôle de propriété, puis forme du back-office.
    return this.toAdmin(await this.operable(actor, id));
  }

  // Charge un direct que l'acteur a le droit d'opérer.
  private async operable(actor: AuthenticatedActor, id: string): Promise<LiveRow> {
    // On cherche en base.
    const row = await this.prisma.client.liveEvent.findUnique({
      where: { id },
      include: INCLUDE,
    });
    // Rien trouvé.
    if (!row) throw notFound('Direct introuvable');
    // Contrôle au niveau de la ressource : le sien, ou droit de gestion.
    if (row.createdById !== actor.id && !can(actor, 'live:manage')) throw forbidden();
    // Direct.
    return row;
  }

  // Références chez le fournisseur.
  private ref(row: LiveEvent): BroadcastRef {
    // Direct jamais créé chez le fournisseur.
    if (!row.externalId || !row.externalStreamId)
      throw conflict('Ce direct n’est relié à aucun flux', 'FLUX_ABSENT');
    // Références.
    return { externalId: row.externalId, streamId: row.externalStreamId };
  }

  // Remet l'adresse et la clé d'envoi ; chaque consultation est tracée.
  async ingest(actor: AuthenticatedActor, id: string) {
    // On vérifie les droits.
    const row = await this.operable(actor, id);
    // Inutile après la fin.
    if (!['PLANIFIE', 'EN_TEST', 'EN_DIRECT'].includes(row.status))
      throw conflict('Ce direct est terminé', 'DIRECT_TERMINE');
    // Lecture à la demande : la clé n'est jamais enregistrée.
    const info = await this.provider.ingest(this.ref(row));
    // Trace sans la clé.
    await this.audit.record({
      action: 'direct.cle_consultee',
      entityType: 'LiveEvent',
      entityId: id,
    });
    // Paramètres.
    return info;
  }

  // Vérifie qu'une transition est permise.
  private assertTransition(from: LiveStatus, to: LiveStatus): void {
    // Machine à états.
    if (!canLiveTransition(from, to))
      throw conflict(`Passage de ${from} à ${to} impossible`, 'TRANSITION_INTERDITE');
  }

  // Enregistre un changement de statut de façon atomique.
  private async move(
    row: { id: string; status: LiveStatus },
    to: LiveStatus,
    data: Prisma.LiveEventUncheckedUpdateManyInput,
    action: string,
    actorId?: string | null,
  ): Promise<boolean> {
    // Transaction unique : statut et trace.
    const moved = await this.prisma.transaction(async (tx) => {
      // Le statut de départ doit être inchangé.
      const { count } = await tx.liveEvent.updateMany({
        where: { id: row.id, status: row.status },
        data: { ...data, status: to, checkedAt: new Date() },
      });
      // Déjà traité par un autre appel.
      if (count === 0) return false;
      // On note l’action dans l’audit.
      await this.audit.record(
        {
          action,
          entityType: 'LiveEvent',
          entityId: row.id,
          details: { de: row.status, vers: to },
          ...(actorId === undefined ? {} : { actorId }),
        },
        tx,
      );
      // Changement effectué.
      return true;
    });
    // La page du direct change à chaque statut (annonce, lecteur, replay). Quand un direct
    // commence ou s'arrête, le héros de l'accueil change aussi.
    if (moved)
      this.revalidation.notify(
        to === 'EN_DIRECT' || row.status === 'EN_DIRECT' ? ['directs', 'accueil'] : ['directs'],
      );
    // Le statut a-t-il changé ?
    return moved;
  }

  // Recharge un direct.
  private async reload(id: string) {
    // On lit.
    const row = await this.prisma.client.liveEvent.findUniqueOrThrow({
      where: { id },
      include: INCLUDE,
    });
    // Forme renvoyée au client.
    return this.toAdmin(row);
  }

  // Passe en test privé.
  async test(actor: AuthenticatedActor, id: string) {
    // On vérifie les droits.
    const row = await this.operable(actor, id);
    // Transition permise.
    this.assertTransition(row.status, 'EN_TEST');
    // Références.
    const ref = this.ref(row);
    // Images reçues ?
    if (!(await this.provider.isReceiving(ref)))
      throw conflict('Aucune image reçue : démarrez l’encodeur', 'FLUX_ABSENT');
    // Fournisseur.
    await this.provider.test(ref.externalId);
    // On enregistre.
    await this.move(row, 'EN_TEST', {}, 'direct.tester');
    // État à jour.
    return this.reload(id);
  }

  // Lance la diffusion publique.
  async start(actor: AuthenticatedActor, id: string) {
    // On vérifie les droits.
    const row = await this.operable(actor, id);
    // Transition permise.
    this.assertTransition(row.status, 'EN_DIRECT');
    // Références.
    const ref = this.ref(row);
    // Images reçues ?
    if (!(await this.provider.isReceiving(ref)))
      throw conflict('Aucune image reçue : démarrez l’encodeur', 'FLUX_ABSENT');
    // Fournisseur.
    await this.provider.start(ref.externalId);
    // On enregistre.
    await this.move(
      row,
      'EN_DIRECT',
      { startedAt: new Date(), lastError: null },
      'direct.demarrer',
    );
    // État à jour.
    return this.reload(id);
  }

  // Termine la diffusion : le replay apparaît aussitôt dans la liste publique.
  async end(actor: AuthenticatedActor, id: string) {
    // On vérifie les droits.
    const row = await this.operable(actor, id);
    // Transition permise.
    this.assertTransition(row.status, 'TERMINE');
    // Fournisseur.
    await this.provider.complete(this.ref(row).externalId);
    // On enregistre.
    await this.move(row, 'TERMINE', { endedAt: new Date() }, 'direct.terminer');
    // État à jour.
    return this.reload(id);
  }

  // Annule un direct jamais diffusé.
  async cancel(actor: AuthenticatedActor, id: string) {
    // On vérifie les droits.
    const row = await this.operable(actor, id);
    // Transition permise (impossible après le début).
    this.assertTransition(row.status, 'ANNULE');
    // Fournisseur.
    if (row.externalId) await this.provider.cancel(row.externalId);
    // Écriture en base.
    await this.move(row, 'ANNULE', {}, 'direct.annuler');
    // État à jour.
    return this.reload(id);
  }

  // Rapprochement automatique avec le fournisseur

  // Vérifie périodiquement chaque direct : c'est la garantie du replay obligatoire.
  async reconcile(now = new Date()): Promise<number> {
    // Date relative.
    const ago = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
    // Seuls les directs utiles sont vérifiés, pour économiser le quota de l'API.
    const rows = await this.prisma.client.liveEvent.findMany({
      where: {
        externalId: { not: null },
        OR: [
          // En cours ou en attente de replay : chaque minute.
          { status: { in: ['EN_TEST', 'EN_DIRECT', 'TERMINE'] } },
          // Annoncé : autour de l'heure prévue (démarrage possible depuis YouTube Studio).
          {
            status: 'PLANIFIE',
            scheduledStartAt: {
              gte: ago(12 * 60),
              lte: new Date(now.getTime() + 15 * MINUTE),
            },
          },
          // Replay indisponible : chaque heure.
          { status: 'REPLAY_INDISPONIBLE', checkedAt: { lt: ago(60) } },
          // Replay disponible : une fois par jour.
          { status: 'REPLAY_DISPONIBLE', checkedAt: { lt: ago(24 * 60) } },
        ],
      },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: 20,
    });
    // Nombre de changements.
    let changes = 0;
    // Traitement un par un : une erreur n'empêche pas les suivants.
    for (const row of rows)
      try {
        // Rapprochement.
        if (await this.reconcileOne(row, now)) changes += 1;
      } catch (error) {
        // Message borné.
        const message = (error instanceof Error ? error.message : 'Erreur').slice(0, 300);
        // Journal.
        this.logger.warn(`Direct ${row.id} : ${message}`);
        // Mémorise l'erreur pour la régie.
        await this.prisma.client.liveEvent.update({
          where: { id: row.id },
          data: { lastError: message, checkedAt: now },
        });
      }
    // On retourne ce qu’on a obtenu.
    return changes;
  }

  // Rapproche un direct de son état réel.
  private async reconcileOne(row: LiveEvent, now: Date): Promise<boolean> {
    // État chez le fournisseur.
    const state = await this.provider.state(row.externalId as string);
    // Change le statut au nom d'une tâche automatique.
    const move = (to: LiveStatus, data: Prisma.LiveEventUncheckedUpdateManyInput, action: string) =>
      this.move(row, to, data, action, null);
    // Selon le statut connu.
    switch (row.status) {
      // Pas encore en direct chez nous.
      case 'PLANIFIE':
      case 'EN_TEST':
        // Démarré depuis YouTube Studio, ou déjà terminé : on rattrape le début.
        if (state.phase === 'direct' || (state.phase === 'termine' && state.startedAt))
          return move(
            'EN_DIRECT',
            { startedAt: state.startedAt ?? now, lastError: null },
            'direct.demarrage_constate',
          );
        // Rien à changer.
        break;
      // En direct chez nous.
      case 'EN_DIRECT':
        // Terminé chez YouTube, ou vidéo supprimée pendant le direct.
        if (state.phase === 'termine' || state.phase === 'absent')
          return move('TERMINE', { endedAt: state.endedAt ?? now }, 'direct.fin_constatee');
        // Alerte avant la limite d'archivage de 12 heures.
        if (row.startedAt && isNearArchiveLimit(row.startedAt, now)) {
          // Message de régie.
          const lastError =
            'Durée proche de 12 h : terminez ce direct puis ouvrez-en un autre, sinon YouTube ne conservera pas de replay.';
          // On enregistre.
          await this.prisma.client.liveEvent.update({
            where: { id: row.id },
            data: { lastError, checkedAt: now },
          });
          // Aucun changement de statut.
          return false;
        }
        // Rien à changer.
        break;
      // Replay attendu ou perdu.
      case 'TERMINE':
      case 'REPLAY_INDISPONIBLE':
        // Archive prête.
        if (state.replayReady)
          return move(
            'REPLAY_DISPONIBLE',
            { replayReadyAt: row.replayReadyAt ?? now, lastError: null },
            'direct.replay_disponible',
          );
        // Vidéo supprimée : alerte visible en régie.
        if (row.status === 'TERMINE' && state.phase === 'absent')
          return move(
            'REPLAY_INDISPONIBLE',
            { lastError: 'Vidéo introuvable chez YouTube : restaurez-la ou contactez la régie.' },
            'direct.replay_perdu',
          );
        // Encore en préparation.
        break;
      // Replay disponible : contrôle de présence.
      case 'REPLAY_DISPONIBLE':
        // Supprimé ou rendu privé.
        if (!state.replayReady)
          return move(
            'REPLAY_INDISPONIBLE',
            { lastError: 'Le replay n’est plus lisible chez YouTube.' },
            'direct.replay_perdu',
          );
        // Toujours lisible.
        break;
      // Annulé : jamais vérifié.
      case 'ANNULE':
        // Rien à faire.
        break;
    }
    // Mémorise la vérification.
    await this.prisma.client.liveEvent.update({
      where: { id: row.id },
      data: { checkedAt: now, lastError: null },
    });
    // Aucun changement de statut.
    return false;
  }
}
