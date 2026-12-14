// Téléversement, préparation, analyse et diffusion des médias.
// Une image est redressée, réduite et réencodée par sharp (sans métadonnées GPS). Un document ou
// un son est analysé par ClamAV dans la file de tâches : tant que l'analyse n'est pas finie, il
// ne peut être ni publié ni téléchargé.

// Nom de stockage aléatoire.
import { randomUUID } from 'node:crypto';
// Flux.
import type { Readable } from 'node:stream';
// Outils NestJS.
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
// Détection du type réel d'un fichier à partir de son contenu.
import { fileTypeFromBuffer } from 'file-type';
// Règle d'autorisation.
import { can } from '@ortm/domain';
// Types Prisma.
import type { MediaAsset, MediaKind, MediaScanStatus } from '@ortm/database';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Empreinte.
import { sha256 } from '../../common/crypto.js';
// Erreurs.
import { AppError, badRequest, conflict, forbidden, notFound } from '../../common/errors.js';
// Assainissement.
import { cleanText } from '../../common/html.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AntivirusService } from '../../infra/antivirus.service.js';
import { AuditService } from '../../infra/audit.service.js';
import { ImageService, isImageMime } from '../../infra/image.service.js';
import { PrismaService, type Db } from '../../infra/prisma.service.js';
import { QueueService, type QueueJob } from '../../infra/queue.service.js';
import { StorageService, type SignedUrl } from '../../infra/storage.service.js';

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

// États d'analyse qui empêchent de servir ou de publier un fichier.
const BLOCKED: MediaScanStatus[] = ['EN_ATTENTE', 'INFECTE'];

// Données de la tâche d'analyse.
interface ScanJob {
  mediaId: string;
}

// Métadonnées d'un téléversement.
export interface UploadMeta {
  // Texte alternatif.
  altText: string;
  // Crédit.
  credit: string;
  // Visibilité.
  visibility: 'PUBLIC' | 'PRIVE';
}

// Fichier reçu, quelle que soit sa source (formulaire du back-office ou import de l'ancien site).
export interface IncomingFile {
  // Contenu brut.
  buffer: Buffer;
  // Nom d'origine, déjà en UTF-8.
  originalName: string;
}

// Vrai si un fichier peut être servi ou publié : analysé sain, ou jamais analysé (image
// réencodée, fichier antérieur à l'antivirus, antivirus coupé hors production).
export function isDeliverable(asset: Pick<MediaAsset, 'scanStatus'>): boolean {
  // Seuls « en attente » et « infecté » bloquent.
  return !BLOCKED.includes(asset.scanStatus);
}

// Service des médias.
@Injectable()
export class MediaService implements OnModuleInit {
  // Journal technique.
  private readonly logger = new Logger('Médias');

  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly images: ImageService,
    private readonly antivirus: AntivirusService,
    private readonly queue: QueueService,
  ) {}

  // La file sait maintenant comment traiter une analyse.
  onModuleInit(): void {
    // Une tâche par fichier à analyser.
    this.queue.register<ScanJob>('media-analyse', (job: QueueJob<ScanJob>) =>
      this.scan(job.data.mediaId),
    );
  }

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
      width: asset.width,
      height: asset.height,
      altText: asset.altText,
      credit: asset.credit,
      scanStatus: asset.scanStatus,
      createdAt: asset.createdAt,
      url: asset.visibility === 'PUBLIC' ? this.url(asset.id) : null,
    };
  }

  // Téléversement depuis le back-office (formulaire multipart).
  async upload(actor: AuthenticatedActor, file: Express.Multer.File | undefined, meta: UploadMeta) {
    // Fichier obligatoire.
    if (!file || file.size === 0)
      throw badRequest('Fichier manquant', 'FICHIER_MANQUANT', [
        { field: 'file', message: 'Sélectionnez un fichier' },
      ]);
    // Multer décode les noms en latin1 : on rétablit l'UTF-8.
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    // Même chemin que l'import.
    return this.toDto(await this.ingest(actor.id, { buffer: file.buffer, originalName }, meta));
  }

  // Enregistre un fichier après vérification de son contenu réel. Sert au téléversement et à
  // l'import de l'ancien site : les mêmes règles s'appliquent partout.
  async ingest(uploaderId: string, file: IncomingFile, meta: UploadMeta): Promise<MediaAsset> {
    // Le type annoncé par le navigateur est ignoré : seul le contenu compte.
    const detected = await fileTypeFromBuffer(file.buffer);
    // Règle correspondante.
    const rule = detected ? ALLOWED[detected.mime] : undefined;
    // Type refusé.
    if (!detected || !rule)
      throw new AppError(415, 'FORMAT_REFUSE', 'Format de fichier non accepté');
    // Taille refusée (avant tout traitement).
    if (file.buffer.length > rule.max)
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
    // Une image est réencodée (taille, orientation, métadonnées effacées) ; le reste est gardé tel quel.
    const prepared =
      rule.kind === 'IMAGE' && isImageMime(detected.mime)
        ? await this.images.prepare(file.buffer, detected.mime)
        : null;
    // Contenu enregistré.
    const data = prepared?.data ?? file.buffer;
    // Un document ou un son attend l'antivirus ; une image réencodée n'en a pas besoin.
    const scanStatus: MediaScanStatus =
      !prepared && this.antivirus.enabled ? 'EN_ATTENTE' : 'NON_ANALYSE';
    // La file doit être prête avant d'ouvrir la transaction (premier démarrage plus long).
    if (scanStatus === 'EN_ATTENTE') await this.queue.ready();
    // Nom de stockage aléatoire, sans rapport avec le nom d'origine.
    const storageKey = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${prepared?.ext ?? detected.ext}`;
    // On écrit le fichier.
    await this.storage.put(storageKey, data, detected.mime);
    try {
      // Enregistrement en base, avec la tâche d'analyse dans la même transaction.
      const asset = await this.prisma.transaction(async (tx) => {
        // Le média.
        const created = await tx.mediaAsset.create({
          data: {
            kind: rule.kind,
            visibility: meta.visibility,
            originalName: cleanText(file.originalName).slice(0, 200),
            storageKey,
            mimeType: detected.mime,
            sizeBytes: data.length,
            sha256: sha256(data),
            width: prepared?.width ?? null,
            height: prepared?.height ?? null,
            scanStatus,
            altText: cleanText(meta.altText),
            credit: cleanText(meta.credit),
            uploadedById: uploaderId,
          },
        });
        // L'analyse part avec le média : jamais l'un sans l'autre.
        if (scanStatus === 'EN_ATTENTE')
          await this.queue.send<ScanJob>('media-analyse', { mediaId: created.id }, tx);
        // Média enregistré.
        return created;
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record({
        action: 'media.televerser',
        entityType: 'MediaAsset',
        entityId: asset.id,
        details: { type: detected.mime, octets: data.length, analyse: scanStatus },
      });
      // On renvoie le résultat.
      return asset;
    } catch (error) {
      // Évite un fichier orphelin.
      await this.storage.remove(storageKey).catch(() => undefined);
      // Propage l'erreur.
      throw error;
    }
  }

  // Analyse antivirus d'un fichier (tâche de la file). Sans effet si le fichier a déjà été traité :
  // une tâche relancée ne fait jamais le travail deux fois.
  async scan(mediaId: string): Promise<void> {
    // Fichier en attente d'analyse.
    const asset = await this.prisma.client.mediaAsset.findUnique({ where: { id: mediaId } });
    if (!asset || asset.deletedAt || asset.scanStatus !== 'EN_ATTENTE') return;
    // Antivirus coupé depuis le téléversement : le fichier reste non analysé.
    if (!this.antivirus.enabled) {
      await this.prisma.client.mediaAsset.update({
        where: { id: mediaId },
        data: { scanStatus: 'NON_ANALYSE' },
      });
      return;
    }
    // Analyse du contenu, lu en flux depuis le stockage. Une panne de ClamAV lève une erreur :
    // la file réessaiera plus tard.
    const result = await this.antivirus.scan(await this.storage.get(asset.storageKey));
    // Fichier sain : il peut désormais être publié.
    if (result.clean) {
      await this.prisma.client.mediaAsset.update({
        where: { id: mediaId },
        data: { scanStatus: 'SAIN', scannedAt: new Date() },
      });
      return;
    }
    // Virus : le média est retiré, puis le fichier effacé du stockage.
    await this.prisma.client.mediaAsset.update({
      where: { id: mediaId },
      data: {
        scanStatus: 'INFECTE',
        scanSignature: result.signature.slice(0, 200),
        scannedAt: new Date(),
        deletedAt: new Date(),
      },
    });
    await this.storage.remove(asset.storageKey);
    // Trace pour l'administration, faite par une tâche automatique.
    await this.audit.record({
      action: 'media.infecte',
      entityType: 'MediaAsset',
      entityId: mediaId,
      details: { signature: result.signature.slice(0, 200), nom: asset.originalName },
      actorId: null,
    });
    // Alerte dans les journaux techniques.
    this.logger.warn(`Fichier infecté retiré (${result.signature})`);
  }

  // Ouvre un média public.
  async openPublic(id: string): Promise<{ asset: MediaAsset; stream: Readable }> {
    // Recherche en base : seuls les fichiers publics, présents et sûrs.
    const asset = await this.prisma.client.mediaAsset.findFirst({
      where: { id, visibility: 'PUBLIC', deletedAt: null, scanStatus: { notIn: BLOCKED } },
    });
    // Absent, privé ou pas encore analysé : même réponse.
    if (!asset) throw notFound('Média introuvable');
    // On envoie le fichier en flux.
    return { asset, stream: await this.storage.get(asset.storageKey) };
  }

  // Ouvre un média sans contrôle de visibilité : l'appelant a déjà vérifié le droit d'accès.
  async open(asset: MediaAsset): Promise<Readable> {
    // Média supprimé, ou pas encore jugé sain.
    if (asset.deletedAt || !isDeliverable(asset)) throw notFound('Média introuvable');
    // Contenu du fichier, en flux.
    return this.storage.get(asset.storageKey);
  }

  // Téléchargement d'un fichier dont l'appelant a vérifié le droit d'accès : en mode S3, une URL
  // signée vers le stockage (le fichier ne transite plus par l'API) ; en local, un flux.
  async download(
    asset: MediaAsset,
  ): Promise<{ redirect: string } | { redirect: null; stream: Readable }> {
    // Média supprimé, ou pas encore jugé sain.
    if (asset.deletedAt || !isDeliverable(asset)) throw notFound('Média introuvable');
    // Stockage distant : le navigateur va chercher le fichier lui-même.
    if (this.storage.isRemote) {
      const { url } = await this.storage.signedUrl(this.signedFile(asset));
      return { redirect: url };
    }
    // Stockage local : l'API envoie le fichier.
    return { redirect: null, stream: await this.storage.get(asset.storageKey) };
  }

  // Fichier à signer pour un média.
  private signedFile(asset: MediaAsset) {
    // Clé, nom d'origine et type vérifié.
    return { key: asset.storageKey, fileName: asset.originalName, contentType: asset.mimeType };
  }

  // URL signée vers un média, même privé, pour son auteur ou un gestionnaire des médias.
  async signedLink(actor: AuthenticatedActor, id: string): Promise<SignedUrl> {
    // Recherche en base.
    const asset = await this.prisma.client.mediaAsset.findFirst({
      where: { id, deletedAt: null },
    });
    // Introuvable.
    if (!asset) throw notFound('Média introuvable');
    // Contrôle au niveau de la ressource, comme pour la suppression.
    if (asset.uploadedById !== actor.id && !can(actor, 'media:manage')) throw forbidden();
    // Pas encore analysé : personne ne l'ouvre.
    if (!isDeliverable(asset))
      throw conflict('Analyse antivirus en cours, réessayez dans un instant', 'ANALYSE_EN_COURS');
    // Lien temporaire.
    return this.storage.signedUrl(this.signedFile(asset));
  }

  // Vérifie qu'un fichier joint peut être publié : présent et jugé sûr par l'antivirus.
  async assertPublishable(id: string | null | undefined, db: Db = this.prisma.client) {
    // Aucun fichier joint.
    if (!id) return;
    // État d'analyse.
    const asset = await db.mediaAsset.findFirst({
      where: { id, deletedAt: null },
      select: { scanStatus: true },
    });
    // Fichier retiré entre-temps (virus trouvé, suppression).
    if (!asset) throw badRequest('Le fichier joint a été retiré', 'MEDIA_INVALIDE');
    // Analyse pas encore faite.
    if (!isDeliverable(asset))
      throw conflict(
        'Le fichier joint est en cours d’analyse antivirus : publiez dans un instant',
        'ANALYSE_EN_COURS',
      );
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
