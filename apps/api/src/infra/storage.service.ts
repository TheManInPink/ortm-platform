// Stockage des fichiers : disque en développement, service compatible S3 en ligne (Cloudflare R2
// pour l'hébergement géré, Garage pour un hébergement par l'ORTM ; voir l'ADR 0014).

// Flux de lecture.
import { createReadStream } from 'node:fs';
// Écriture et suppression.
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
// Chemins sûrs.
import { dirname, resolve, sep } from 'node:path';
// Type de flux.
import type { Readable } from 'node:stream';
// Client S3 officiel (fonctionne aussi avec R2, Garage, SeaweedFS…).
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
// Signature des URL temporaires (calcul local, sans appel réseau).
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Clé dérivée et signature.
import { deriveKey, sameSignature, sign } from '../common/crypto.js';
// Erreurs.
import { AppError, notFound } from '../common/errors.js';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Racine du monorepo : base du dossier local, quel que soit le dossier d'exécution.
const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../../..');

// Chemin de l'API qui sert les fichiers signés du mode local.
export const LOCAL_SIGNED_PATH = '/api/v1/files/signed';

// Ce qu'il faut pour signer l'accès à un fichier.
export interface SignedFile {
  // Clé de stockage.
  key: string;
  // Nom proposé au téléchargement.
  fileName: string;
  // Type du contenu.
  contentType: string;
}

// URL temporaire et sa date d'expiration.
export interface SignedUrl {
  // Adresse complète, utilisable sans jeton de connexion.
  url: string;
  // Fin de validité.
  expiresAt: Date;
}

// Paramètres d'une URL signée du mode local, tels qu'ils arrivent dans la requête.
export interface LocalSignedQuery {
  key: string;
  name: string;
  type: string;
  expires: number;
  signature: string;
}

// En-tête Content-Disposition d'un téléchargement : nom simple pour les anciens navigateurs,
// nom exact (accents compris) pour les autres.
export function attachmentHeader(fileName: string): string {
  // Nom simplifié en caractères sûrs.
  const ascii = fileName.replace(/[^\w.-]+/g, '_');
  // Les deux formes, selon la RFC 6266.
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// Service de stockage.
@Injectable()
export class StorageService {
  // Client S3, absent en mode local.
  private readonly s3: S3Client | null;
  // Dossier racine du mode local.
  private readonly root: string;
  // Clé de signature des URL du mode local, dérivée de la clé principale.
  private readonly signingKey: Buffer;

  // Prépare le pilote choisi.
  constructor(@Inject(ENV) private readonly env: Env) {
    // Chemin absolu du dossier local.
    this.root = resolve(WORKSPACE_ROOT, env.STORAGE_LOCAL_DIR);
    // Clé propre à cet usage.
    this.signingKey = deriveKey(env.ENCRYPTION_KEY, 'ortm:url-signee');
    // Client S3 éventuel.
    this.s3 =
      env.STORAGE_DRIVER === 's3'
        ? new S3Client({
            region: env.S3_REGION ?? 'auto',
            // Adresse d'un service compatible. Garage et R2 acceptent les chemins « /bucket/clé ».
            ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: true } : {}),
            // Identifiants explicites ou rôle de la plateforme.
            ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
              ? {
                  credentials: {
                    accessKeyId: env.S3_ACCESS_KEY_ID,
                    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
                  },
                }
              : {}),
            // Garage et R2 ne calculent pas les sommes de contrôle CRC des nouveaux SDK : on ne
            // les envoie que si l'opération l'exige.
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
          })
        : null;
  }

  // Vrai en mode S3 : les téléchargements partent alors directement du stockage.
  get isRemote(): boolean {
    // Présence du client.
    return this.s3 !== null;
  }

  // Convertit une clé en chemin local en interdisant toute sortie du dossier.
  private localPath(key: string): string {
    // Chemin absolu.
    const path = resolve(this.root, key);
    // Défense contre « ../ ».
    if (!path.startsWith(this.root + sep)) throw notFound();
    // Chemin sûr.
    return path;
  }

  // Enregistre un fichier.
  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    // Mode S3.
    if (this.s3) {
      // Téléversement.
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.env.S3_BUCKET,
          Key: key,
          Body: data,
          ContentType: contentType,
        }),
      );
      // Fin.
      return;
    }
    // Chemin local.
    const path = this.localPath(key);
    // On crée le sous-dossier.
    await mkdir(dirname(path), { recursive: true });
    // Écriture ; échoue si le fichier existe déjà.
    await writeFile(path, data, { flag: 'wx' });
  }

  // Ouvre un fichier en lecture.
  async get(key: string): Promise<Readable> {
    // Mode S3.
    if (this.s3) {
      // Téléchargement.
      const result = await this.s3.send(
        new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
      );
      // Corps absent.
      if (!result.Body) throw notFound('Fichier introuvable');
      // On envoie le fichier en flux.
      return result.Body as Readable;
    }
    // Chemin local.
    const path = this.localPath(key);
    // Vérifie l'existence pour renvoyer une 404 propre.
    await stat(path).catch(() => {
      // Fichier absent.
      throw notFound('Fichier introuvable');
    });
    // On envoie le fichier en flux.
    return createReadStream(path);
  }

  // Supprime un fichier (enregistrement en base raté, virus trouvé).
  async remove(key: string): Promise<void> {
    // Mode S3.
    if (this.s3) {
      // On supprime.
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
      // Fin.
      return;
    }
    // Mode local.
    await rm(this.localPath(key), { force: true });
  }

  // URL temporaire vers un fichier privé, toujours en téléchargement (jamais affiché dans la
  // page). Qui la reçoit peut lire le fichier sans compte jusqu'à son expiration : on ne la
  // donne qu'après avoir vérifié le droit d'accès.
  async signedUrl(
    file: SignedFile,
    ttlSeconds = this.env.SIGNED_URL_TTL_SECONDS,
  ): Promise<SignedUrl> {
    // Date d'expiration, à la seconde.
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    // Mode S3 : le service de stockage vérifie lui-même la signature (AWS Signature V4).
    if (this.s3) {
      // Lecture de l'objet, avec les en-têtes que le stockage renverra au navigateur.
      const command = new GetObjectCommand({
        Bucket: this.env.S3_BUCKET,
        Key: file.key,
        ResponseContentDisposition: attachmentHeader(file.fileName),
        ResponseContentType: file.contentType,
      });
      // Signature locale, sans appel réseau.
      const url = await getSignedUrl(this.s3, command, { expiresIn: ttlSeconds });
      // Adresse et expiration.
      return { url, expiresAt: new Date(expires * 1000) };
    }
    // Mode local : l'API sert le fichier elle-même et vérifie notre propre signature.
    const query = new URLSearchParams({
      key: file.key,
      name: file.fileName,
      type: file.contentType,
      expires: String(expires),
    });
    // La signature couvre la clé, le nom, le type et l'expiration : rien ne peut être changé.
    query.set('signature', this.localSignature(file, expires));
    // Adresse complète.
    return {
      url: `${this.env.PUBLIC_API_URL}${LOCAL_SIGNED_PATH}?${query.toString()}`,
      expiresAt: new Date(expires * 1000),
    };
  }

  // Signature d'une URL du mode local.
  private localSignature(file: SignedFile, expires: number): string {
    // Champs séparés par un saut de ligne, qui ne peut apparaître dans aucun d'eux.
    return sign(this.signingKey, [file.key, file.fileName, file.contentType, expires].join('\n'));
  }

  // Vérifie une URL signée du mode local et renvoie le fichier qu'elle désigne.
  verifyLocal(query: LocalSignedQuery): SignedFile {
    // Ce chemin n'existe pas en mode S3 : les URL viennent alors du stockage.
    if (this.s3) throw notFound();
    // Fichier désigné.
    const file = { key: query.key, fileName: query.name, contentType: query.type };
    // Signature fausse ou paramètres modifiés.
    if (!sameSignature(query.signature, this.localSignature(file, query.expires)))
      throw new AppError(403, 'SIGNATURE_INVALIDE', 'Lien invalide');
    // Lien expiré : on le dit clairement, pour qu'on en redemande un.
    if (query.expires * 1000 < Date.now())
      throw new AppError(410, 'LIEN_EXPIRE', 'Ce lien a expiré, demandez-en un nouveau');
    // Fichier autorisé.
    return file;
  }
}
