// Stockage des fichiers : disque en développement, service compatible S3 en production.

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
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Erreur 404.
import { notFound } from '../common/errors.js';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Racine du monorepo : base du dossier local, quel que soit le dossier d'exécution.
const WORKSPACE_ROOT = resolve(import.meta.dirname, '../../../..');

// Service de stockage.
@Injectable()
export class StorageService {
  // Client S3, absent en mode local.
  private readonly s3: S3Client | null;
  // Dossier racine du mode local.
  private readonly root: string;

  // Prépare le pilote choisi.
  constructor(@Inject(ENV) private readonly env: Env) {
    // Chemin absolu du dossier local.
    this.root = resolve(WORKSPACE_ROOT, env.STORAGE_LOCAL_DIR);
    // Client S3 éventuel.
    this.s3 =
      env.STORAGE_DRIVER === 's3'
        ? new S3Client({
            region: env.S3_REGION ?? 'auto',
            // Adresse d'un service compatible.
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
          })
        : null;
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

  // Supprime un fichier (utilisé uniquement si l'enregistrement en base échoue).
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
}
