// Calcul du contraste entre deux couleurs, avec la formule des WCAG 2.2.
// Il sert aux tests du thème, et pourra servir plus tard pour vérifier une couleur choisie
// dans le back-office.

// Une couleur écrite « #rrggbb ».
const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

// Luminance relative d'une couleur, entre 0 (noir) et 1 (blanc).
export function relativeLuminance(hex: string): number {
  // On lit les trois composantes.
  const match = HEX.exec(hex);
  // Seul le format « #rrggbb » est accepté, pour éviter les erreurs silencieuses.
  if (!match) throw new Error(`Couleur invalide : ${hex}`);
  // Chaque composante passe de l'échelle sRGB à une échelle linéaire.
  const [r, g, b] = match.slice(1).map((part) => {
    // Valeur entre 0 et 1.
    const value = parseInt(part, 16) / 255;
    // Formule des WCAG.
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  // L'œil est plus sensible au vert, d'où des poids différents.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Rapport de contraste entre deux couleurs, de 1 (identiques) à 21 (noir sur blanc).
export function contrastRatio(first: string, second: string): number {
  // La couleur la plus claire va au numérateur, quel que soit l'ordre des arguments.
  const [light, dark] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  // Formule des WCAG.
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}
