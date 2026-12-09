// Génère les logos vectoriels PROVISOIRES des chaînes ORTM dans images/logos/.
// Ils reprennent l'identité des PNG fournis (cartouche vert, bandes jaune et rouge) et serviront
// tant que l'ORTM n'a pas transmis ses fichiers officiels. Utilisation : node tools/generate-logos.mjs

// Écriture des fichiers.
import { mkdirSync, writeFileSync } from 'node:fs';
// Chemins.
import { resolve } from 'node:path';

// Dossier de sortie.
const outDir = resolve(import.meta.dirname, '..', 'images', 'logos');
// On le crée s'il n'existe pas.
mkdirSync(outDir, { recursive: true });

// Couleurs relevées sur le logo fourni, proches de celles du drapeau malien.
const VERT = '#3aab3f';
const JAUNE = '#f6d11f';
const ROUGE = '#d9262c';

// Police large et grasse disponible sur presque tous les postes.
const FONT = "'Arial Black', 'Segoe UI Black', 'Helvetica Neue', Arial, sans-serif";

// Petite icône d'ondes radio, dessinée à gauche du texte pour les radios.
const ondes = (x, y) => `
  <g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round">
    <circle cx="${x}" cy="${y}" r="3" fill="#fff" stroke="none"/>
    <path d="M ${x + 8} ${y - 8} a 11 11 0 0 1 0 16"/>
    <path d="M ${x + 14} ${y - 14} a 19 19 0 0 1 0 28"/>
  </g>`;

// Dessine un cartouche avec son texte. « largeur » s'adapte à la longueur du nom.
function cartouche({ texte, largeur, radio = false, taille = 44 }) {
  // Hauteur commune à tous les logos.
  const h = 60;
  // Le texte commence après l'icône pour les radios.
  const debut = radio ? 58 : 16;
  // On assemble le SVG : les trois couches décalées donnent l'effet des bandes.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur + 12} ${h}" role="img" aria-label="${texte}">
  <title>${texte} (logo provisoire)</title>
  <rect x="12" y="0" width="${largeur}" height="${h - 6}" rx="11" fill="${ROUGE}"/>
  <rect x="6" y="3" width="${largeur}" height="${h - 6}" rx="11" fill="${JAUNE}"/>
  <rect x="0" y="6" width="${largeur}" height="${h - 6}" rx="11" fill="${VERT}"/>${radio ? ondes(22, 33) : ''}
  <text x="${debut}" y="${6 + (h - 6) / 2}" dominant-baseline="central" fill="#fff"
        font-family="${FONT}" font-weight="900" font-style="italic" font-size="${taille}"
        textLength="${largeur - debut - 14}" lengthAdjust="spacingAndGlyphs">${texte}</text>
</svg>
`;
}

// Liste des logos à produire : nom de fichier, texte, largeur, radio ou non.
const LOGOS = [
  ['ortm.svg', { texte: 'ORTM', largeur: 214 }],
  ['ortm1.svg', { texte: 'ORTM 1', largeur: 250 }],
  ['ortm2.svg', { texte: 'ORTM 2', largeur: 250 }],
  ['radio-mali.svg', { texte: 'RADIO MALI', largeur: 330, radio: true, taille: 36 }],
  ['chaine2.svg', { texte: 'CHAÎNE 2', largeur: 280, radio: true, taille: 36 }],
  ['radio-rurale.svg', { texte: 'RADIO RURALE', largeur: 370, radio: true, taille: 36 }],
];

// Écriture de chaque fichier.
for (const [fichier, options] of LOGOS) writeFileSync(resolve(outDir, fichier), cartouche(options));

// Icône carrée pour l'onglet du navigateur et l'application mobile.
writeFileSync(
  resolve(outDir, 'ortm-icone.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="ORTM">
  <title>ORTM (icône provisoire)</title>
  <rect x="8" y="0" width="56" height="56" rx="12" fill="${ROUGE}"/>
  <rect x="4" y="4" width="56" height="56" rx="12" fill="${JAUNE}"/>
  <rect x="0" y="8" width="56" height="56" rx="12" fill="${VERT}"/>
  <text x="28" y="36" text-anchor="middle" dominant-baseline="central" fill="#fff"
        font-family="${FONT}" font-weight="900" font-style="italic" font-size="34">O</text>
</svg>
`,
);

// Résumé.
console.log(`${LOGOS.length + 1} logos écrits dans ${outDir}`);
