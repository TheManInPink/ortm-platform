// Tests de la préparation des images : taille réduite et métadonnées (position GPS) effacées.

// Bibliothèque d'images, ici pour fabriquer des photos de test et relire le résultat.
import sharp from 'sharp';
// Service testé.
import { IMAGE_MAX_SIDE, ImageService } from './image.service.js';

// Service sans dépendance.
const images = new ImageService();

// Photo JPEG de test, avec un appareil et une position GPS dans l'EXIF.
async function photo(width: number, height: number): Promise<Buffer> {
  return (
    sharp({ create: { width, height, channels: 3, background: '#2f6f4f' } })
      .jpeg()
      // Bloc EXIF : IFD0 (appareil) et IFD3 (GPS, ici Bamako).
      .withExif({
        IFD0: { Make: 'Appareil de test', Model: 'Modèle 1' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '12/1 39/1 0/1',
          GPSLongitudeRef: 'W',
          GPSLongitude: '8/1 0/1 0/1',
        },
      })
      .toBuffer()
  );
}

describe('préparation des images', () => {
  // Le point clé : la position GPS ne doit jamais être publiée.
  it('efface l’EXIF, donc la position GPS de la photo', async () => {
    // La photo d'origine porte bien un EXIF.
    const original = await photo(800, 600);
    expect((await sharp(original).metadata()).exif).toBeDefined();
    // Après préparation : plus aucun EXIF, ni XMP, ni IPTC.
    const prepared = await images.prepare(original, 'image/jpeg');
    const meta = await sharp(prepared.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    // Le texte « Appareil de test » ne reste nulle part dans le fichier.
    expect(prepared.data.includes('Appareil de test')).toBe(false);
    // Même format, même taille (elle était déjà petite).
    expect(prepared).toMatchObject({ mimeType: 'image/jpeg', ext: 'jpg', width: 800, height: 600 });
  });

  // Grande photo.
  it('réduit une grande image sans changer ses proportions', async () => {
    const prepared = await images.prepare(await photo(4000, 2000), 'image/jpeg');
    expect(prepared.width).toBe(IMAGE_MAX_SIDE);
    expect(prepared.height).toBe(IMAGE_MAX_SIDE / 2);
  });

  // Petite image.
  it('n’agrandit jamais une petite image et garde le format PNG', async () => {
    // PNG d'un pixel.
    const png = await sharp({ create: { width: 1, height: 1, channels: 4, background: '#fff' } })
      .png()
      .toBuffer();
    const prepared = await images.prepare(png, 'image/png');
    expect(prepared).toMatchObject({ mimeType: 'image/png', ext: 'png', width: 1, height: 1 });
    expect((await sharp(prepared.data).metadata()).format).toBe('png');
  });

  // Fichier abîmé.
  it('refuse une image tronquée avec une erreur 415', async () => {
    // Les premiers octets seulement.
    const broken = (await photo(400, 300)).subarray(0, 200);
    await expect(images.prepare(broken, 'image/jpeg')).rejects.toMatchObject({
      status: 415,
      code: 'IMAGE_ILLISIBLE',
    });
  });
});
