// Fonctions de texte et de date partagées par l'API et le site.

// Fuseau éditorial officiel de l'ORTM.
export const EDITORIAL_TIME_ZONE = 'Africa/Bamako';

// Transforme un titre en identifiant d'URL lisible : « Ségou : la fête ! » → « segou-la-fete ».
export function slugify(input: string, maxLength = 90): string {
  // Suite de transformations appliquées dans l'ordre.
  return (
    input
      // Sépare les lettres de leurs accents.
      .normalize('NFD')
      // Supprime les accents.
      .replace(/[̀-ͯ]/g, '')
      // Traite les ligatures françaises.
      .replace(/œ/gi, 'oe')
      .replace(/æ/gi, 'ae')
      // Traite les lettres bambara usuelles.
      .replace(/ɛ/gi, 'e')
      .replace(/ɔ/gi, 'o')
      .replace(/ɲ/gi, 'ny')
      .replace(/ŋ/gi, 'ng')
      // Minuscules.
      .toLowerCase()
      // Tout ce qui n'est pas alphanumérique devient un tiret.
      .replace(/[^a-z0-9]+/g, '-')
      // Longueur maximale.
      .slice(0, maxLength)
      // Supprime les tirets aux extrémités.
      .replace(/^-+|-+$/g, '')
  );
}

// Date de calendrier (AAAA-MM-JJ) correspondant à un instant dans le fuseau éditorial.
export function editorialDay(instant: Date): string {
  // Le format canadien produit exactement AAAA-MM-JJ.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EDITORIAL_TIME_ZONE,
  }).format(instant);
}

// Date de publication affichée « 01 décembre, 2026 » (format JJ MM, AAAA du cahier des charges).
export function formatPublicationDate(instant: Date): string {
  // Découpe la date en éléments français.
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: EDITORIAL_TIME_ZONE,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).formatToParts(instant);
  // Extrait la valeur d'un élément.
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  // Recompose le format attendu.
  return `${value('day')} ${value('month')}, ${value('year')}`;
}

// Extrait l'identifiant (11 caractères) d'une vidéo YouTube depuis une URL ou l'identifiant lui-même.
export function parseYouTubeId(input: string): string | null {
  // Cas simple : l'identifiant est déjà isolé.
  if (/^[\w-]{11}$/.test(input)) return input;
  // Formes d'URL reconnues : watch, youtu.be, live, embed, shorts.
  const match =
    /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})(?:[?&#/].*)?$/.exec(
      input,
    );
  // Renvoie l'identifiant ou null si l'URL n'est pas reconnue.
  return match?.[1] ?? null;
}
