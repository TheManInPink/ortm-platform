// Préparation des images téléversées avec sharp (libvips) : on les redresse, on les réduit à une
// taille raisonnable et on les réencode. Le réencodage efface toutes les métadonnées (EXIF, GPS,
// modèle de l'appareil, XMP) : une photo prise sur le terrain ne révèle pas où était le
// journaliste. Il neutralise aussi un contenu caché dans le fichier, d'où l'absence d'antivirus
// pour les images.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Traitement d'images.
import sharp from 'sharp';
// Erreur métier.
import { AppError } from '../common/errors.js';

// Côté le plus long, en pixels : assez pour un écran large, bien plus léger qu'une photo brute.
export const IMAGE_MAX_SIDE = 2048;
// Nombre maximal de pixels lus : une image « bombe » de 100 000 × 100 000 est refusée tout de suite.
const MAX_INPUT_PIXELS = 50_000_000;

// Formats d'image acceptés, et leur extension de fichier.
const FORMATS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
} as const;

// Type d'image accepté.
export type ImageMime = keyof typeof FORMATS;

// Image prête à être enregistrée.
export interface PreparedImage {
  // Contenu réencodé, sans métadonnées.
  data: Buffer;
  // Type du contenu (le même qu'à l'entrée).
  mimeType: ImageMime;
  // Extension du fichier.
  ext: string;
  // Dimensions finales.
  width: number;
  height: number;
}

// Vrai si le type est une image que l'on sait préparer.
export function isImageMime(mime: string): mime is ImageMime {
  // Recherche dans la liste.
  return mime in FORMATS;
}

// Service de préparation des images.
@Injectable()
export class ImageService {
  // Prépare une image : orientation, taille, réencodage dans le même format.
  async prepare(input: Buffer, mimeType: ImageMime): Promise<PreparedImage> {
    try {
      // Lecture stricte : un fichier tronqué ou corrompu est refusé.
      let pipeline = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
        // Applique l'orientation EXIF, puisque l'EXIF va disparaître.
        .rotate()
        // Réduit sans jamais agrandir, en gardant les proportions.
        .resize({
          width: IMAGE_MAX_SIDE,
          height: IMAGE_MAX_SIDE,
          fit: 'inside',
          withoutEnlargement: true,
        });
      // Réencodage dans le format d'origine. Sans « withMetadata() », sharp n'écrit aucune
      // métadonnée : c'est son comportement par défaut, et on ne le change pas.
      if (mimeType === 'image/jpeg') pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
      else if (mimeType === 'image/png') pipeline = pipeline.png({ compressionLevel: 9 });
      else if (mimeType === 'image/webp') pipeline = pipeline.webp({ quality: 80 });
      else pipeline = pipeline.avif({ quality: 55 });
      // Contenu et informations finales.
      const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
      // Image prête.
      return { data, mimeType, ext: FORMATS[mimeType], width: info.width, height: info.height };
    } catch {
      // Fichier illisible, trop grand ou corrompu : même réponse qu'un format refusé.
      throw new AppError(415, 'IMAGE_ILLISIBLE', 'Image illisible ou trop grande');
    }
  }
}
