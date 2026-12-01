// Communiqués du Conseil des ministres et documents de la Direction.

// Flux.
import type { Readable } from 'node:stream';
// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Types et outils du domaine.
import {
  slugify,
  type CommuniqueInput,
  type CommuniqueQuery,
  type DocumentInput,
  type DocumentQuery,
} from '@ortm/domain';
// Types Prisma.
import type { MediaAsset, Prisma } from '@ortm/database';
// Acteur.
import { assertCan, type AuthenticatedActor } from '../../common/actor.js';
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
// Médias.
import { MediaService } from '../media/media.service.js';

// Types contenant des données personnelles (loi malienne n° 2013-015) : toujours sensibles.
const SENSITIVE_TYPES: DocumentInput['type'][] = ['CV_AGENT', 'RESULTAT_BAC', 'RESULTAT_DEF'];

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
  // Dépendances injectées.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
  ) {}

  // Vérifie qu'un fichier joint est un document existant.
  private async assertDocument(id: string | null): Promise<void> {
    // Aucun fichier.
    if (!id) return;
    // Recherche.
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

  // -------------------------------------------------------------------------------------
  // Communiqués
  // -------------------------------------------------------------------------------------

  // Représentation publique.
  private toCommunique(row: Prisma.CommuniqueGetPayload<{ include: typeof COMMUNIQUE_INCLUDE }>) {
    // Champs publics.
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
    // Identifiants.
    return { id: { in: rows.map((row) => row.id) } };
  }

  // Liste publique.
  async communiques(query: CommuniqueQuery) {
    // Filtres.
    const where: Prisma.CommuniqueWhereInput = {
      AND: [{ status: 'PUBLIE' }, await this.dateFilter(query)],
    };
    // Éléments et total.
    const [rows, total] = await Promise.all([
      this.prisma.client.communique.findMany({
        where,
        orderBy: { sessionDate: 'desc' },
        include: COMMUNIQUE_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.communique.count({ where }),
    ]);
    // Page.
    return toPage(
      rows.map((row) => this.toCommunique(row)),
      total,
      query,
    );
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
    // Résultat.
    return rows;
  }

  // Charge un communiqué publié.
  private async publishedCommunique(slug: string) {
    // Recherche.
    const row = await this.prisma.client.communique.findFirst({
      where: { slug, status: 'PUBLIE' },
      include: COMMUNIQUE_INCLUDE,
    });
    // Absent.
    if (!row) throw notFound('Communiqué introuvable');
    // Communiqué.
    return row;
  }

  // Détail public.
  async communique(slug: string) {
    // Représentation.
    return this.toCommunique(await this.publishedCommunique(slug));
  }

  // Téléchargement de la pièce jointe.
  async communiqueFile(slug: string): Promise<{ asset: MediaAsset; stream: Readable }> {
    // Communiqué publié.
    const { document } = await this.publishedCommunique(slug);
    // Aucune pièce.
    if (!document) throw notFound('Aucune pièce jointe');
    // Flux.
    return { asset: document, stream: await this.media.open(document) };
  }

  // Crée ou remplace un communiqué.
  async saveCommunique(id: string | null, input: CommuniqueInput) {
    // Pièce valide.
    await this.assertDocument(input.documentId);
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
    // Écriture.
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
    // Trace.
    await this.audit.record({
      action: id ? 'communique.modifier' : 'communique.creer',
      entityType: 'Communique',
      entityId: row.id,
      details: { statut: input.status },
    });
    // Représentation.
    return this.toCommunique(row);
  }

  // -------------------------------------------------------------------------------------
  // Documents de la Direction
  // -------------------------------------------------------------------------------------

  // Représentation publique.
  private toDocument(
    row: Prisma.InstitutionalDocumentGetPayload<{ include: typeof DOCUMENT_INCLUDE }>,
  ) {
    // Champs publics.
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      description: row.description,
      year: row.year,
      region: row.region,
      stream: row.stream,
      deadlineAt: row.deadlineAt,
      // Le site doit ajouter « noindex » sur ces documents.
      noindex: row.isSensitive,
      publishedAt: row.publishedAt,
      status: row.status,
      file: this.file(row.media, `/api/v1/documents/${row.id}/download`),
    };
  }

  // Liste publique.
  async documents(query: DocumentQuery) {
    // Filtres.
    const where: Prisma.InstitutionalDocumentWhereInput = {
      status: 'PUBLIE',
      ...(query.type ? { type: query.type } : {}),
      ...(query.year ? { year: query.year } : {}),
      ...(query.region ? { region: { slug: query.region } } : {}),
      ...(query.stream ? { stream: query.stream } : {}),
    };
    // Éléments et total.
    const [rows, total] = await Promise.all([
      this.prisma.client.institutionalDocument.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { title: 'asc' }],
        include: DOCUMENT_INCLUDE,
        ...pageArgs(query),
      }),
      this.prisma.client.institutionalDocument.count({ where }),
    ]);
    // Page.
    return toPage(
      rows.map((row) => this.toDocument(row)),
      total,
      query,
    );
  }

  // Téléchargement contrôlé : seul un document publié est servi.
  async documentFile(
    id: string,
  ): Promise<{ asset: MediaAsset; stream: Readable; sensitive: boolean }> {
    // Recherche.
    const row = await this.prisma.client.institutionalDocument.findFirst({
      where: { id, status: 'PUBLIE' },
      include: { media: true },
    });
    // Absent, non publié ou sans fichier : même réponse.
    if (!row?.media) throw notFound('Document introuvable');
    // Flux.
    return {
      asset: row.media,
      stream: await this.media.open(row.media),
      sensitive: row.isSensitive,
    };
  }

  // Crée ou remplace un document.
  async saveDocument(actor: AuthenticatedActor, id: string | null, input: DocumentInput) {
    // Fichier valide.
    await this.assertDocument(input.mediaId);
    // La sensibilité découle du type et ne peut pas être contournée par un formulaire.
    const isSensitive = SENSITIVE_TYPES.includes(input.type);
    // Document existant.
    const existing = id
      ? await this.prisma.client.institutionalDocument.findUnique({ where: { id } })
      : null;
    // Absent.
    if (id && !existing) throw notFound('Document introuvable');
    // Publication ou modification d'un document à données personnelles : décision formelle.
    if ((isSensitive || existing?.isSensitive) && input.status === 'PUBLIE')
      assertCan(actor, 'document:publish-sensitive');
    // Un fichier à données personnelles doit rester privé : jamais d'adresse directe.
    if (isSensitive && input.mediaId) {
      // Vérification.
      const open = await this.prisma.client.mediaAsset.count({
        where: { id: input.mediaId, visibility: 'PUBLIC' },
      });
      // Refus.
      if (open > 0)
        throw badRequest('Téléversez ce fichier en visibilité « PRIVE »', 'MEDIA_PUBLIC', [
          { field: 'mediaId', message: 'Le fichier doit être privé' },
        ]);
    }
    // Publication sans fichier : refusée, sauf biographie rédigée.
    if (input.status === 'PUBLIE' && !input.mediaId && input.type !== 'BIOGRAPHIE_DG')
      throw badRequest('Un fichier est obligatoire pour publier', 'FICHIER_MANQUANT');
    // Données assainies.
    const data = {
      ...input,
      title: cleanText(input.title),
      description: cleanText(input.description),
      deadlineAt: input.deadlineAt ? new Date(input.deadlineAt) : null,
      isSensitive,
      // La première date de publication est conservée.
      publishedAt: input.status === 'PUBLIE' ? (existing?.publishedAt ?? new Date()) : null,
    };
    // Écriture.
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
    // Trace.
    await this.audit.record({
      action: id ? 'document.modifier' : 'document.creer',
      entityType: 'InstitutionalDocument',
      entityId: row.id,
      details: { type: input.type, statut: input.status, sensible: isSensitive },
    });
    // Représentation.
    return this.toDocument(row);
  }
}
