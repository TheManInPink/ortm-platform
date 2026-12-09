// Vérifie les couleurs du thème : contraste WCAG AA et fidélité aux logos.
// Les couleurs sont lues directement dans theme.css, donc le test suit toute modification.

// Lecture de fichiers.
import { readFileSync } from 'node:fs';
// Construction de chemins.
import { join } from 'node:path';
// Fonction testée.
import { contrastRatio } from './contrast';

// Contenu de la feuille de style du thème.
const css = readFileSync(join(import.meta.dirname, '..', 'theme.css'), 'utf8');
// Toutes les couleurs déclarées, par nom : { 'vert-700': '#29782c', ... }.
const colors = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, name, value]) => [name, value]),
);

// Renvoie la valeur d'une couleur, ou échoue si elle n'existe pas dans le thème.
function color(name: string): string {
  // Valeur lue dans le CSS.
  const value = colors[name];
  // Un nom mal écrit doit faire échouer le test, pas le faire passer.
  if (!value) throw new Error(`Couleur absente du thème : ${name}`);
  return value;
}

// Associations texte / fond utilisées dans les interfaces. Toute nouvelle association de
// texte doit être ajoutée ici. Seuil 4,5:1 : texte normal, critère 1.4.3 (niveau AA).
const textPairs: [text: string, background: string][] = [
  // Texte courant.
  ['encre', 'papier'],
  ['encre', 'fond'],
  ['encre-douce', 'papier'],
  ['encre-douce', 'fond'],
  // En-tête sombre du back-office.
  ['papier', 'encre'],
  // Liens et boutons verts, et texte blanc sur un bouton vert.
  ['vert-700', 'papier'],
  ['vert-700', 'fond'],
  ['papier', 'vert-700'],
  // Messages de réussite.
  ['vert-900', 'vert-50'],
  // Bandeau jaune avec un texte couleur encre.
  ['encre', 'jaune-400'],
  ['jaune-800', 'papier'],
  ['encre', 'jaune-50'],
  // Rouge : liens d'alerte, boutons de suppression, messages d'erreur.
  ['rouge-600', 'papier'],
  ['papier', 'rouge-600'],
  ['rouge-700', 'papier'],
  ['papier', 'rouge-700'],
  ['rouge-900', 'rouge-50'],
];

// Contrastes du texte.
describe('thème : contraste du texte', () => {
  // Un cas par association, pour voir tout de suite laquelle échoue.
  it.each(textPairs)('%s sur %s atteint 4,5:1', (text, background) => {
    expect(contrastRatio(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  // Le contour de focus est un élément d'interface : seuil 3:1 (critère 1.4.11).
  it('le contour de focus se voit sur les deux fonds', () => {
    expect(contrastRatio(color('vert-700'), color('papier'))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(color('vert-700'), color('fond'))).toBeGreaterThanOrEqual(3);
  });

  // Rappel écrit dans theme.css : le vert et le jaune des logos ne suffisent pas pour du texte.
  it('le vert et le jaune des logos sont trop clairs pour écrire sur du blanc', () => {
    expect(contrastRatio(color('vert-500'), color('papier'))).toBeLessThan(4.5);
    expect(contrastRatio(color('jaune-400'), color('papier'))).toBeLessThan(4.5);
  });
});

// Couleurs de base.
describe('thème : couleurs des logos', () => {
  // Le logo principal du dépôt sert de référence.
  it('reprend exactement le vert, le jaune et le rouge du logo ORTM', () => {
    // Fichier SVG du logo.
    const logo = readFileSync(
      join(import.meta.dirname, '..', '..', '..', '..', 'images', 'logos', 'ortm.svg'),
      'utf8',
    ).toLowerCase();
    // Les trois couleurs du thème sont bien celles du logo.
    expect(logo).toContain(`fill="${color('vert-500')}"`);
    expect(logo).toContain(`fill="${color('jaune-400')}"`);
    expect(logo).toContain(`fill="${color('rouge-600')}"`);
  });
});

// Calcul lui-même.
describe('contrastRatio', () => {
  // Valeurs connues des WCAG.
  it('donne 21 pour du noir sur du blanc et 1 pour deux couleurs identiques', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#3aab3f', '#3aab3f')).toBe(1);
  });

  // L'ordre des couleurs ne change rien.
  it('ne dépend pas de l’ordre des couleurs', () => {
    expect(contrastRatio('#ffffff', '#29782c')).toBe(contrastRatio('#29782c', '#ffffff'));
  });

  // Format refusé.
  it('refuse une couleur qui n’est pas au format #rrggbb', () => {
    expect(() => contrastRatio('vert', '#ffffff')).toThrow('Couleur invalide');
  });
});
