// Petites mises en forme en français, partagées par les pages et les composants.

// Noms des mois, de janvier (1) à décembre (12).
export const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

// Nom d'un mois (1 à 12).
export function monthName(month: number): string {
  return MONTHS[month - 1] ?? '';
}

// Date de calendrier « 2026-12-04 » écrite « 4 décembre 2026 ». On découpe le texte au lieu
// de passer par Date : aucune surprise de fuseau horaire.
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return day;
  return `${date} ${monthName(month)} ${year}`;
}

// Poids d'un fichier lisible par tout le monde : « 245 Ko », « 1,2 Mo ».
export function formatSize(bytes: number): string {
  // Moins d'un kilo-octet.
  if (bytes < 1024) return `${bytes} octets`;
  // Kilo-octets, arrondis.
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  // Méga-octets, avec une décimale et une virgule.
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

// Type d'un fichier en clair, d'après son type MIME.
export function fileKind(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'tableur';
  if (mimeType.includes('word')) return 'document Word';
  return 'fichier';
}
