// Communiqués du Conseil des ministres et documents de la Direction.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Types et outils du domaine.
import {
  slugify,
  type AdminCommuniqueQuery,
  type AdminDocumentQuery,
  type CommuniqueInput,
  type CommuniqueQuery,
  type DocumentInput,
  type DocumentQuery,
} from '@ortm/domain';
// Types Prisma.
import type { MediaAsset, Prisma } from '@ortm/database';
// Suffixe aléatoire.
import { randomSuffix } from '../../common/crypto.js';
// Erreurs.
import { badRequest, notFound } from '../../common/errors.js';
// Assainissement.
import { cleanHtml, cleanText } from '../../common/html.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RevalidationService } from '../../infra/revalidation.service.js';
// Médias.
import { MediaService } from '../media/media.service.js';

// Relations d'un communiqué.
const COMMUNIQUE_INCLUDE = { document: true } satisfies Prisma.CommuniqueInclude;
// Relations d'un document.
const DOCUMENT_INCLUDE = {
  media: true,
  region: { select: { name: true, slug: true } },
} satisfies Prisma.InstitutionalDocumentInclude;

// Service institutionnel.
@Injectable()
export class InstitutionService {
  // Services injectés par NestJS.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Vérifie qu'un fichier joint est un document existant.
  private async assertDocument(id: string | null): Promise<void> {
    // Aucun fichier.
    if (!id) return;
    // On cherche en base.
    const count = await this.prisma.client.mediaAsset.count({
      where: { id, kind: 'DOCUMENT', deletedAt: null },
    });
    // Inadapté.
    if (count === 0) throw badRequest('Fichier PDF ou tableur introuvable', 'MEDIA_INVALIDE');
  }

  // Description publique d'un fichier, sans son emplacement.
  private file(asset: MediaAsset | null, downloadPath: string) {
    // Aucun fichier.
    if (!asset || asset.deletedAt) return null;
    // Type, poids et adresse de téléchargement contrôlée.
    return {
      name: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      downloadPath,
    };
  }

  // Communiqués

  // Représentation publique.
  private toCommunique(row: Prisma.CommuniqueGetPayload<{ include: typeof COMMUNIQUE_INCLUDE }>) {
    // Champs qu’on peut montrer au public.
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      sessionDate: row.sessionDate.toISOString().slice(0, 10),
      body: row.body,
      status: row.status,
      file: this.file(row.document, `/api/v1/communiques/${row.slug}/download`),
    };
  }

  // Représentation du back-office : la forme publique, plus ce qu'il faut pour le formulaire.
  private toAdminCommunique(
    row: Prisma.CommuniqueGetPayload<{ include: typeof COMMUNIQUE_INCLUDE }>,
  ) {
    // Pièce jointe : son identifiant et son nom, pour la garder ou la remplacer.
    return {
      ...this.toCommunique(row),
      documentId: row.documentId,
      fileName: row.document && !row.document.deletedAt ? row.document.originalName : null,
      // Analyse antivirus de la pièce : le formulaire prévient tant qu'elle n'est pas finie.
      fileScanStatus: row.document && !row.document.deletedAt ? row.document.scanStatus : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  // Intervalle de dates correspondant aux filtres année/mois/jour.
  private async dateFilter(query: CommuniqueQuery): Promise<Prisma.CommuniqueWhereInput> {
    // Aucun filtre.
    if (!query.year && !query.month && !query.day) return {};
    // Année complète, mois ou jour précis : intervalle indexable.
    if (query.year && (query.month || !query.day)) {
      // Mois de départ (0 à 11).
      const month = query.month ? query.month - 1 : 0;
      // Début.
      const start = Date.UTC(query.year, month, query.day ?? 1);
      // Fin exclue.
      const end = query.day
        ? Date.UTC(query.year, month, query.day + 1)
        : query.month
          ? Date.UTC(query.year, month + 1, 1)
          : Date.UTC(query.year + 1, 0, 1);
      // Intervalle.
      return { sessionDate: { gte: new Date(start), lt: new Date(end) } };
    }
    // Combinaisons partielles (« tous les mois de mars ») : extraction en SQL paramétré.
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT id FROM communiques
      WHERE (${query.year ?? null}::int IS NULL OR EXTRACT(YEAR FROM session_date) = ${query.year ?? null}::int)
        AND (${query.month ?? null}::int IS NULL OR EXTRACT(MONTH FROM session_date) = ${query.month ?? null}::int)
        AND (${query.day ?? null}::int IS NULL OR EXTRACT(DAY FROM session_date) = ${query.day ?? null}::int)
    `;
    // Les identifiants.
    return { id: { in: rows.map((row) => row.id) } };
  }

  // Liste publique.
  async communiques(query: CommuniqueQuery) {
    // Les filtres de la recherche.
    const where: Prisma.CommuniqueWhereInput = {
      AND: [{ status: 'PUBLIE' }, await this.dateFilter(query)],
    };
    // On lit la page et le total en même temps.
    const [rows, total] = await Promise.all([
      this.prisma.client.communique.findMany({
        where,
        // Sessions les plus récentes d'abord, sauf demande contraire.
        orderBy: { sessionDate: query.sort === 'ancien' ? 'asc' : 'desc' },
        include: COMMUNIQUE_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.communique.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toCommunique(row)),
      total,
      query,
    );
  }

  // Liste du back-office : tous les statuts, avec les mêmes filtres de date.
  async adminCommuniques(query: AdminCommuniqueQuery) {
    // Les filtres de la recherche.
    const where: Prisma.CommuniqueWhereInput = {
      AND: [query.status ? { status: query.status } : {}, await this.dateFilter(query)],
    };
    // On lit la page et le total en même temps.
    const [rows, total] = await Promise.all([
      this.prisma.client.communique.findMany({
        where,
        // Sessions les plus récentes d'abord, sauf demande contraire.
        orderBy: [{ sessionDate: query.sort === 'ancien' ? 'asc' : 'desc' }, { title: 'asc' }],
        include: COMMUNIQUE_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.communique.count({ where }),
    ]);
    // Page de résultats.
    return toPage(
      rows.map((row) => this.toAdminCommunique(row)),
      total,
      query,
    );
  }

  // Fiche du back-office, quel que soit le statut.
  async adminCommunique(id: string) {
    // Recherche en base.
    const row = await this.prisma.client.communique.findUnique({
      where: { id },
      include: COMMUNIQUE_INCLUDE,
    });
    // S’il n’existe pas, on s’arrête là.
    if (!row) throw notFound('Communiqué introuvable');
    // Forme du back-office.
    return this.toAdminCommunique(row);
  }

  // Années et mois disponibles, pour construire les filtres.
  async communiqueArchive() {
    // Regroupement.
    const rows = await this.prisma.client.$queryRaw<
      { year: number; month: number; count: number }[]
    >`
      SELECT EXTRACT(YEAR FROM session_date)::int AS year,
             EXTRACT(MONTH FROM session_date)::int AS month,
             COUNT(*)::int AS count
      FROM communiques
      WHERE status = 'PUBLIE'
      GROUP BY 1, 2
      ORDER BY 1 DESC, 2 DESC
    `;
    // On retourne ce qu’on a obtenu.
    return rows;
  }

  // Charge un communiqué publié.
  private async publishedCommunique(slug: string) {
    // Recherche en base.
    const row = await this.prisma.client.communique.findFirst({
      where: { slug, status: 'PUBLIE' },
      include: COMMUNIQUE_INCLUDE,
    });
    // S’il n’existe pas, on s’arrête là.
    if (!row) throw notFound('Communiqué introuvable');
    // Communiqué.
    return row;
  }

  // Détail public.
  async communique(slug: string) {
    // Forme renvoyée au client.
    return this.toCommunique(await this.publishedCommunique(slug));
  }

  // Pièce jointe d'un communiqué publié (le contrôleur l'envoie ou redirige vers le stockage).
  async communiqueFile(slug: string): Promise<MediaAsset> {
    // Communiqué publié.
    const { document } = await this.publishedCommunique(slug);
    // Aucune pièce.
    if (!document) throw notFound('Aucune pièce jointe');
    // Fichier à télécharger.
    return document;
  }

  // Crée ou remplace un communiqué.
  async saveCommunique(id: string | null, input: CommuniqueInput) {
    // Pièce valide.
    await this.assertDocument(input.documentId);
    // Publication : la pièce doit avoir passé l'antivirus.
    if (input.status === 'PUBLIE') await this.media.assertPublishable(input.documentId);
    // Communiqué existant, pour une modification.
    if (id && (await this.prisma.client.communique.count({ where: { id } })) === 0)
      throw notFound('Communiqué introuvable');
    // Données assainies.
    const data = {
      title: cleanText(input.title),
      sessionDate: new Date(input.sessionDate),
      body: cleanHtml(input.body),
      documentId: input.documentId,
      status: input.status,
    };
    // Un communiqué publié contient un texte ou une pièce.
    if (input.status === 'PUBLIE' && !cleanText(data.body) && !data.documentId)
      throw badRequest('Ajoutez un texte ou une pièce jointe', 'COMMUNIQUE_VIDE');
    // On écrit en base.
    const row = id
      ? await this.prisma.client.communique.update({
          where: { id },
          data,
          include: COMMUNIQUE_INCLUDE,
        })
      : await this.prisma.client.communique.create({
          data: {
            ...data,
            // La date rend l'adresse lisible ; le suffixe évite les collisions.
            slug: `${input.sessionDate}-${slugify(data.title, 60)}-${randomSuffix()}`,
          },
          include: COMMUNIQUE_INCLUDE,
        });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: id ? 'communique.modifier' : 'communique.creer',
      entityType: 'Communique',
      entityId: row.id,
      details: { statut: input.status },
    });
    // Le bloc « Communiqué du Conseil des ministres » du site change.
    this.revalidation.notify(['communiques']);
    // Forme du back-office, seul à appeler cette route.
    return this.toAdminCommunique(row);
  }

  // Documents de la Direction

  // Représentation publique.
  private toDocument(
    row: Prisma.InstitutionalDocumentGetPayload<{ include: typeof DOCUMENT_INCLUDE }>,
  ) {
    // Seulement les champs publics.
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      description: row.description,
      year: row.year,
      region: row.region,
      deadlineAt: row.deadlineAt,
      publishedAt: row.publishedAt,
      status: row.status,
      file: this.file(row.media, `/api/v1/documents/${row.id}/download`),
    };
  }

  // Représentation du back-office : la forme publique, plus ce qu'il faut pour le formulaire.
  private toAdminDocument(
    row: Prisma.InstitutionalDocumentGetPayload<{ include: typeof DOCUMENT_INCLUDE }>,
  ) {
    // Identifiants du fichier et de la région, et nom du fichier.
    return {
      ...this.toDocument(row),
      mediaId: row.mediaId,
      regionId: row.regionId,
      fileName: row.media && !row.media.deletedAt ? row.media.originalName : null,
      // Analyse antivirus du fichier : le formulaire prévient tant qu'elle n'est pas finie.
      fileScanStatus: row.media && !row.media.deletedAt ? row.media.scanStatus : null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  // Liste publique.
  async documents(query: DocumentQuery) {
    // Les filtres de la recherche.
    const where: Prisma.InstitutionalDocumentWhereInput = {
      status: 'PUBLIE',
      ...(query.type ? { type: query.type } : {}),
      ...(query.year ? { year: query.year } : {}),
      ...(query.region ? { region: { slug: query.region } } : {}),
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.institutionalDocument.findMany({
        where,
        // Tri demandé (le titre départage les égalités).
        orderBy:
          query.sort === 'titre'
            ? [{ title: 'asc' }]
            : [{ publishedAt: query.sort === 'ancien' ? 'asc' : 'desc' }, { title: 'asc' }],
        include: DOCUMENT_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.institutionalDocument.count({ where }),
    ]);
    // On renvoie la page.
    return toPage(
      rows.map((row) => this.toDocument(row)),
      total,
      query,
    );
  }

  // Liste du back-office : tous les statuts, avec les mêmes filtres.
  async adminDocuments(query: AdminDocumentQuery) {
    // Les filtres de la recherche.
    const where: Prisma.InstitutionalDocumentWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.year ? { year: query.year } : {}),
      ...(query.region ? { region: { slug: query.region } } : {}),
    };
    // La page demandée et le nombre total.
    const [rows, total] = await Promise.all([
      this.prisma.client.institutionalDocument.findMany({
        where,
        // Les derniers modifiés d'abord : un brouillon n'a pas de date de publication.
        orderBy:
          query.sort === 'titre'
            ? [{ title: 'asc' }]
            : [{ updatedAt: query.sort === 'ancien' ? 'asc' : 'desc' }, { title: 'asc' }],
        include: DOCUMENT_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.institutionalDocument.count({ where }),
    ]);
    // On renvoie la page.
    return toPage(
      rows.map((row) => this.toAdminDocument(row)),
      total,
      query,
    );
  }

  // Fiche du back-office, quel que soit le statut.
  async adminDocument(id: string) {
    // Recherche en base.
    const row = await this.prisma.client.institutionalDocument.findUnique({
      where: { id },
      include: DOCUMENT_INCLUDE,
    });
    // Rien trouvé.
    if (!row) throw notFound('Document introuvable');
    // Forme du back-office.
    return this.toAdminDocument(row);
  }

  // Téléchargement contrôlé : seul le fichier d'un document publié est servi.
  async documentFile(id: string): Promise<MediaAsset> {
    // On cherche en base.
    const row = await this.prisma.client.institutionalDocument.findFirst({
      where: { id, status: 'PUBLIE' },
      include: { media: true },
    });
    // Absent, non publié ou sans fichier : même réponse.
    if (!row?.media) throw notFound('Document introuvable');
    // Fichier à télécharger.
    return row.media;
  }

  // Crée ou remplace un document.
  async saveDocument(id: string | null, input: DocumentInput) {
    // Fichier valide.
    await this.assertDocument(input.mediaId);
    // Publication : le fichier doit avoir passé l'antivirus.
    if (input.status === 'PUBLIE') await this.media.assertPublishable(input.mediaId);
    // Document existant.
    const existing = id
      ? await this.prisma.client.institutionalDocument.findUnique({ where: { id } })
      : null;
    // Rien trouvé.
    if (id && !existing) throw notFound('Document introuvable');
    // Publication sans fichier : refusée, sauf biographie rédigée.
    if (input.status === 'PUBLIE' && !input.mediaId && input.type !== 'BIOGRAPHIE_DG')
      throw badRequest('Un fichier est obligatoire pour publier', 'FICHIER_MANQUANT');
    // Données assainies.
    const data = {
      ...input,
      title: cleanText(input.title),
      description: cleanText(input.description),
      deadlineAt: input.deadlineAt ? new Date(input.deadlineAt) : null,
      // La première date de publication est conservée.
      publishedAt: input.status === 'PUBLIE' ? (existing?.publishedAt ?? new Date()) : null,
    };
    // On écrit en base.
    const row = id
      ? await this.prisma.client.institutionalDocument.update({
          where: { id },
          data,
          include: DOCUMENT_INCLUDE,
        })
      : await this.prisma.client.institutionalDocument.create({
          data,
          include: DOCUMENT_INCLUDE,
        });
    // On garde une trace dans le journal d’audit.
    await this.audit.record({
      action: id ? 'document.modifier' : 'document.creer',
      entityType: 'InstitutionalDocument',
      entityId: row.id,
      details: { type: input.type, statut: input.status },
    });
    // Les pages de la Direction du site changent.
    this.revalidation.notify(['direction']);
    // Forme du back-office, seul à appeler cette route.
    return this.toAdminDocument(row);
  }
}
