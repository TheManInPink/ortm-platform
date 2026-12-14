// Journaux télévisés, émissions et épisodes.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Outils du domaine.
import {
  parseYouTubeId,
  slugify,
  type EpisodeInput,
  type NewscastInput,
  type NewscastQuery,
  type Pagination,
  type ProgramInput,
  type ProgramQuery,
} from '@ortm/domain';
// Types Prisma.
import type { Prisma } from '@ortm/database';
// Suffixe aléatoire.
import { randomSuffix } from '../../common/crypto.js';
// Erreurs.
import { badRequest, notFound } from '../../common/errors.js';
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

// Relations d'un journal.
const NEWSCAST_INCLUDE = {
  slot: { include: { channel: { select: { name: true, slug: true } } } },
  thumbnail: true,
} satisfies Prisma.NewscastInclude;

// Relations d'une émission.
const PROGRAM_INCLUDE = {
  channel: { select: { name: true, slug: true } },
  region: { select: { name: true, slug: true } },
  cover: true,
} satisfies Prisma.ProgramInclude;

// Source de lecture saisie.
interface Playback {
  // Fournisseur.
  provider: 'YOUTUBE' | 'HLS' | 'FICHIER' | null;
  // Référence.
  mediaRef: string | null;
}

// Service audiovisuel.
@Injectable()
export class BroadcastService {
  // NestJS nous fournit ces services.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Normalise et vérifie une source de lecture.
  private async playback(input: Playback, published: boolean): Promise<Playback> {
    // Erreur sur le champ concerné.
    const fail = (message: string) =>
      badRequest('Source de lecture invalide', 'SOURCE_INVALIDE', [{ field: 'mediaRef', message }]);
    // Fournisseur et référence vont ensemble.
    if (!input.provider || !input.mediaRef) {
      // Un seul des deux est fourni.
      if (input.provider || input.mediaRef) throw fail('Fournisseur et référence vont ensemble');
      // Publication sans source.
      if (published) throw fail('Une source est obligatoire pour publier');
      // Brouillon sans source.
      return { provider: null, mediaRef: null };
    }
    // YouTube : seul l'identifiant est conservé.
    if (input.provider === 'YOUTUBE') {
      // Extraction.
      const id = parseYouTubeId(input.mediaRef);
      // Adresse non reconnue.
      if (!id) throw fail('Adresse YouTube non reconnue');
      // Identifiant.
      return { provider: 'YOUTUBE', mediaRef: id };
    }
    // Flux adaptatif : HTTPS obligatoire.
    if (input.provider === 'HLS') {
      // Adresse invalide.
      if (!URL.canParse(input.mediaRef) || new URL(input.mediaRef).protocol !== 'https:')
        throw fail('Adresse HTTPS attendue');
      // Adresse.
      return { provider: 'HLS', mediaRef: input.mediaRef };
    }
    // Fichier téléversé : doit être un son public existant.
    const isId = /^[0-9a-f-]{36}$/i.test(input.mediaRef);
    // On cherche en base.
    const asset = isId
      ? await this.prisma.client.mediaAsset.findFirst({
          where: {
            id: input.mediaRef,
            kind: { in: ['AUDIO', 'VIDEO'] },
            visibility: 'PUBLIC',
            deletedAt: null,
          },
        })
      : null;
    // Inadapté.
    if (!asset) throw fail('Média audio ou vidéo public introuvable');
    // Référence.
    return { provider: 'FICHIER', mediaRef: asset.id };
  }

  // Transforme une source enregistrée en informations pour le lecteur.
  private player(row: { provider: string | null; mediaRef: string | null }) {
    // Aucune source.
    if (!row.provider || !row.mediaRef) return null;
    // YouTube : domaine sans cookie de suivi.
    if (row.provider === 'YOUTUBE')
      return {
        kind: 'YOUTUBE',
        videoId: row.mediaRef,
        url: `https://www.youtube-nocookie.com/embed/${row.mediaRef}`,
      };
    // Fichier : adresse de l'API.
    if (row.provider === 'FICHIER')
      return { kind: 'FICHIER', videoId: null, url: this.media.url(row.mediaRef) };
    // Flux adaptatif.
    return { kind: 'HLS', videoId: null, url: row.mediaRef };
  }

  // Journaux télévisés

  // Créneaux actifs.
  async slots() {
    // Ordre d'affichage.
    return this.prisma.client.newscastSlot.findMany({
      where: { isActive: true },
      orderBy: { position: 'asc' },
      include: { channel: { select: { name: true, slug: true } } },
    });
  }

  // Représentation publique d'un journal.
  private toNewscast(row: Prisma.NewscastGetPayload<{ include: typeof NEWSCAST_INCLUDE }>) {
    // Champs qu’on peut montrer au public.
    return {
      id: row.id,
      title: row.title,
      summary: row.summary,
      // Jour de calendrier sans heure.
      airDate: row.airDate.toISOString().slice(0, 10),
      slot: { slug: row.slot.slug, label: row.slot.label, time: row.slot.time },
      channel: row.slot.channel,
      thumbnail: this.media.image(row.thumbnail),
      player: this.player(row),
      status: row.status,
    };
  }

  // Liste publique.
  async newscasts(query: NewscastQuery) {
    // Les filtres de la recherche.
    const where: Prisma.NewscastWhereInput = {
      status: 'PUBLIE',
      // Jour.
      ...(query.date ? { airDate: new Date(query.date) } : {}),
      // Créneau et chaîne.
      slot: {
        isActive: true,
        ...(query.slot ? { slug: query.slot } : {}),
        ...(query.channel ? { channel: { slug: query.channel } } : {}),
      },
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.newscast.findMany({
        where,
        // Du plus récent au plus ancien, ou l'inverse.
        orderBy:
          query.sort === 'ancien'
            ? [{ airDate: 'asc' }, { slot: { time: 'asc' } }]
            : [{ airDate: 'desc' }, { slot: { time: 'desc' } }],
        include: NEWSCAST_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.newscast.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toNewscast(row)),
      total,
      query,
    );
  }

  // Crée ou remplace une édition.
  async saveNewscast(id: string | null, input: NewscastInput) {
    // Vignette valide.
    await this.media.assertPublicImage(input.thumbnailId);
    // Source valide.
    const playback = await this.playback(input, input.status === 'PUBLIE');
    // Données.
    const data = {
      slotId: input.slotId,
      airDate: new Date(input.airDate),
      title: cleanText(input.title),
      summary: cleanText(input.summary),
      thumbnailId: input.thumbnailId,
      status: input.status,
      ...playback,
    };
    // Écriture en base.
    const row = id
      ? await this.prisma.client.newscast.update({
          where: { id },
          data,
          include: NEWSCAST_INCLUDE,
        })
      : await this.prisma.client.newscast.create({ data, include: NEWSCAST_INCLUDE });
    // Trace dans le journal d’audit.
    await this.audit.record({
      action: id ? 'journal.modifier' : 'journal.creer',
      entityType: 'Newscast',
      entityId: row.id,
      details: { statut: input.status },
    });
    // Les journaux du jour sont dans le héros de l'accueil, et tous dans la page des journaux.
    this.revalidation.notify(['accueil', 'audiovisuel']);
    // On renvoie le résultat.
    return this.toNewscast(row);
  }

  // Émissions

  // Représentation publique d'une émission.
  private toProgram(row: Prisma.ProgramGetPayload<{ include: typeof PROGRAM_INCLUDE }>) {
    // Seulement les champs publics.
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      hostName: row.hostName,
      isSport: row.isSport,
      channel: row.channel,
      region: row.region,
      cover: this.media.image(row.cover),
      status: row.status,
    };
  }

  // Liste publique.
  async programs(query: ProgramQuery) {
    // Les filtres de la recherche.
    const where: Prisma.ProgramWhereInput = {
      status: 'PUBLIE',
      channel: { isActive: true, ...(query.channel ? { slug: query.channel } : {}) },
      ...(query.sport === undefined ? {} : { isSport: query.sport }),
      ...(query.region ? { region: { slug: query.region } } : {}),
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.program.findMany({
        where,
        // Ordre choisi par la rédaction, ou ordre alphabétique.
        orderBy:
          query.sort === 'titre' ? [{ title: 'asc' }] : [{ position: 'asc' }, { title: 'asc' }],
        include: PROGRAM_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.program.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toProgram(row)),
      total,
      query,
    );
  }

  // Émission publique et ses épisodes.
  async program(slug: string, query: Pagination) {
    // Recherche en base.
    const row = await this.prisma.client.program.findFirst({
      where: { slug, status: 'PUBLIE' },
      include: PROGRAM_INCLUDE,
    });
    // Absente.
    if (!row) throw notFound('Émission introuvable');
    // Filtre des épisodes.
    const where: Prisma.EpisodeWhereInput = { programId: row.id, status: 'PUBLIE' };
    // Épisodes et total.
    const [episodes, total] = await Promise.all([
      this.prisma.client.episode.findMany({
        where,
        orderBy: [{ airedAt: 'desc' }, { createdAt: 'desc' }],
        ...pageArgs(query),
      }),
      this.prisma.client.episode.count({ where }),
    ]);
    // On retourne ce qu’on a obtenu.
    return {
      ...this.toProgram(row),
      episodes: toPage(
        episodes.map((episode) => this.toEpisode(episode)),
        total,
        query,
      ),
    };
  }

  // Crée ou remplace une émission.
  async saveProgram(id: string | null, input: ProgramInput) {
    // Visuel valide.
    await this.media.assertPublicImage(input.coverId);
    // Données assainies.
    const data = {
      ...input,
      title: cleanText(input.title),
      description: cleanText(input.description),
      hostName: input.hostName ? cleanText(input.hostName) : null,
    };
    // Écriture ; l'identifiant d'URL reste stable après création.
    const row = id
      ? await this.prisma.client.program.update({
          where: { id },
          data,
          include: PROGRAM_INCLUDE,
        })
      : await this.prisma.client.program.create({
          data: { ...data, slug: slugify(data.title) },
          include: PROGRAM_INCLUDE,
        });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: id ? 'emission.modifier' : 'emission.creer',
      entityType: 'Program',
      entityId: row.id,
      details: { statut: input.status },
    });
    // Les pages des émissions, des radios et du sport changent.
    this.revalidation.notify(['audiovisuel']);
    // On retourne ce qu’on a obtenu.
    return this.toProgram(row);
  }

  // Épisodes

  // Représentation publique d'un épisode.
  private toEpisode(row: Prisma.EpisodeGetPayload<object>) {
    // Champs qu’on peut montrer au public.
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      durationSec: row.durationSec,
      transcript: row.transcript,
      airedAt: row.airedAt,
      player: this.player(row),
      status: row.status,
    };
  }

  // Crée ou remplace un épisode.
  async saveEpisode(programId: string, id: string | null, input: EpisodeInput) {
    // Émission existante.
    const program = await this.prisma.client.program.findUnique({
      where: { id: programId },
    });
    // Absente.
    if (!program) throw notFound('Émission introuvable');
    // Source valide.
    const playback = await this.playback(input, input.status === 'PUBLIE');
    // Données assainies.
    const data = {
      title: cleanText(input.title),
      description: cleanText(input.description),
      transcript: input.transcript ? cleanText(input.transcript) : null,
      durationSec: input.durationSec,
      airedAt: input.airedAt ? new Date(input.airedAt) : null,
      status: input.status,
      ...playback,
    };
    // Écriture ; le filtre sur l'émission évite de modifier l'épisode d'une autre.
    const row = id
      ? await this.prisma.client.episode.update({ where: { id, programId }, data })
      : await this.prisma.client.episode.create({
          data: {
            ...data,
            programId,
            // Deux épisodes peuvent porter le même titre.
            slug: `${slugify(`${program.slug}-${data.title}`, 100)}-${randomSuffix()}`,
          },
        });
    // Trace dans le journal d’audit.
    await this.audit.record({
      action: id ? 'episode.modifier' : 'episode.creer',
      entityType: 'Episode',
      entityId: row.id,
      details: { statut: input.status },
    });
    // La page de l'émission montre ses épisodes.
    this.revalidation.notify(['audiovisuel']);
    // On renvoie le résultat.
    return this.toEpisode(row);
  }
}
