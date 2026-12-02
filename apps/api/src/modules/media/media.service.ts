// Téléversement et diffusion des médias.

// Outil de chemin.
import { randomUUID } from 'node:crypto';
// Flux.
import type { Readable } from 'node:stream';
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Détection du type réel d'un fichier à partir de son contenu.
import { fileTypeFromBuffer } from 'file-type';
// Règle d'autorisation.
import { can } from '@ortm/domain';
// Types Prisma.
import type { MediaAsset, MediaKind } from '@ortm/database';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Empreinte.
import { sha256 } from '../../common/crypto.js';
// Erreurs.
import { AppError, badRequest, forbidden, notFound } from '../../common/errors.js';
// Assainissement.
import { cleanText } from '../../common/html.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService, type Db } from '../../infra/prisma.service.js';
import { StorageService } from '../../infra/storage.service.js';

// Mio en octets.
const MB = 1024 * 1024;

// Types acceptés : nature et taille maximale. Le SVG est exclu car il peut contenir des scripts.
const ALLOWED: Record<string, { kind: MediaKind; max: number }> = {
  'image/jpeg': { kind: 'IMAGE', max: 8 * MB },
  'image/png': { kind: 'IMAGE', max: 8 * MB },
  'image/webp': { kind: 'IMAGE', max: 8 * MB },
  'image/avif': { kind: 'IMAGE', max: 8 * MB },
  'audio/mpeg': { kind: 'AUDIO', max: 25 * MB },
  'audio/x-m4a': { kind: 'AUDIO', max: 25 * MB },
  'application/pdf': { kind: 'DOCUMENT', max: 20 * MB },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    kind: 'DOCUMENT',
    max: 10 * MB,
  },
};

// Taille maximale absolue, appliquée dès la réception.
export const MAX_UPLOAD_BYTES = 25 * MB;

// Métadonnées d'un téléversement.
export interface UploadMeta {
  // Texte alternatif.
  altText: string;
  // Crédit.
  credit: string;
  // Visibilité.
  visibility: 'PUBLIC' | 'PRIVE';
}

// Service des médias.
@Injectable()
export class MediaService {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  // Adresse publique d'un média.
  url(id: string): string {
    // Passe par l'API : l'emplacement réel du fichier n'est jamais révélé.
    return `${this.env.PUBLIC_API_URL}/api/v1/media/${id}/content`;
  }

  // Représentation publique d'une image liée.
  image(asset: MediaAsset | null | undefined) {
    // Absente, supprimée ou privée : rien n'est exposé.
    if (!asset || asset.deletedAt || asset.visibility !== 'PUBLIC') return null;
    // Champs utiles à l'affichage.
    return {
      id: asset.id,
      url: this.url(asset.id),
      altText: asset.altText,
      credit: asset.credit,
    };
  }

  // Représentation d'administration.
  toDto(asset: MediaAsset) {
    // La clé de stockage et l'empreinte restent internes.
    return {
      id: asset.id,
      kind: asset.kind,
      visibility: asset.visibility,
      originalName: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      altText: asset.altText,
      credit: asset.credit,
      createdAt: asset.createdAt,
      url: asset.visibility === 'PUBLIC' ? this.url(asset.id) : null,
    };
  }

  // Enregistre un fichier après vérification de son contenu réel.
  async upload(actor: AuthenticatedActor, file: Express.Multer.File | undefined, meta: UploadMeta) {
    // Fichier obligatoire.
    if (!file || file.size === 0)
      throw badRequest('Fichier manquant', 'FICHIER_MANQUANT', [
        { field: 'file', message: 'Sélectionnez un fichier' },
      ]);
    // Le type annoncé par le navigateur est ignoré : seul le contenu compte.
    const detected = await fileTypeFromBuffer(file.buffer);
    // Règle correspondante.
    const rule = detected ? ALLOWED[detected.mime] : undefined;
    // Type refusé.
    if (!detected || !rule)
      throw new AppError(415, 'FORMAT_REFUSE', 'Format de fichier non accepté');
    // Taille refusée.
    if (file.size > rule.max)
      throw new AppError(
        413,
        'TROP_VOLUMINEUX',
        `Taille maximale pour ce format : ${rule.max / MB} Mio`,
      );
    // Une image publique doit être décrite (accessibilité).
    if (rule.kind === 'IMAGE' && meta.visibility === 'PUBLIC' && !meta.altText)
      throw badRequest('Texte alternatif obligatoire', 'ALT_OBLIGATOIRE', [
        { field: 'altText', message: 'Décrivez l’image en une phrase' },
      ]);
    // Nom de stockage aléatoire, sans rapport avec le nom d'origine.
    const storageKey = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${detected.ext}`;
    // On écrit le fichier.
    await this.storage.put(storageKey, file.buffer, detected.mime);
    try {
      // Enregistrement en base.
      const asset = await this.prisma.client.mediaAsset.create({
        data: {
          kind: rule.kind,
          visibility: meta.visibility,
          // Multer décode les noms en latin1 : on rétablit l'UTF-8.
          originalName: cleanText(Buffer.from(file.originalname, 'latin1').toString('utf8')).slice(
            0,
            200,
          ),
          storageKey,
          mimeType: detected.mime,
          sizeBytes: file.size,
          sha256: sha256(file.buffer),
          altText: cleanText(meta.altText),
          credit: cleanText(meta.credit),
          uploadedById: actor.id,
        },
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record({
        action: 'media.televerser',
        entityType: 'MediaAsset',
        entityId: asset.id,
        details: { type: detected.mime, octets: file.size },
      });
      // On renvoie le résultat.
      return this.toDto(asset);
    } catch (error) {
      // Évite un fichier orphelin.
      await this.storage.remove(storageKey).catch(() => undefined);
      // Propage l'erreur.
      throw error;
    }
  }

  // Ouvre un média public.
  async openPublic(id: string): Promise<{ asset: MediaAsset; stream: Readable }> {
    // Recherche en base.
    const asset = await this.prisma.client.mediaAsset.findFirst({
      where: { id, visibility: 'PUBLIC', deletedAt: null },
    });
    // Absent ou privé : même réponse.
    if (!asset) throw notFound('Média introuvable');
    // On envoie le fichier en flux.
    return { asset, stream: await this.storage.get(asset.storageKey) };
  }

  // Ouvre un média sans contrôle de visibilité : l'appelant a déjà vérifié le droit d'accès.
  async open(asset: MediaAsset): Promise<Readable> {
    // Média supprimé.
    if (asset.deletedAt) throw notFound('Média introuvable');
    // Contenu du fichier, en flux.
    return this.storage.get(asset.storageKey);
  }

  // Vérifie qu'un média peut être utilisé comme illustration publique.
  async assertPublicImage(id: string | null | undefined, db: Db = this.prisma.client) {
    // Aucun média demandé.
    if (!id) return;
    // On cherche en base.
    const count = await db.mediaAsset.count({
      where: { id, kind: 'IMAGE', visibility: 'PUBLIC', deletedAt: null },
    });
    // Inadapté.
    if (count === 0) throw badRequest('Image introuvable ou non publique', 'MEDIA_INVALIDE');
  }

  // Suppression logique par son auteur ou par un gestionnaire.
  async remove(actor: AuthenticatedActor, id: string): Promise<void> {
    // Recherche en base.
    const asset = await this.prisma.client.mediaAsset.findFirst({
      where: { id, deletedAt: null },
    });
    // Introuvable.
    if (!asset) throw notFound('Média introuvable');
    // Contrôle au niveau de la ressource.
    if (asset.uploadedById !== actor.id && !can(actor, 'media:manage')) throw forbidden();
    // Suppression logique : le fichier sera purgé selon la politique de rétention.
    await this.prisma.client.mediaAsset.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'media.supprimer',
      entityType: 'MediaAsset',
      entityId: id,
    });
  }
}
