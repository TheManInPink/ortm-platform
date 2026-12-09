// Assainissement du HTML saisi par les rédacteurs (protection contre les scripts injectés).

// Bibliothèque éprouvée fonctionnant par liste blanche.
import sanitizeHtml from 'sanitize-html';

// Configuration : tout ce qui n'est pas listé est supprimé.
const OPTIONS: sanitizeHtml.IOptions = {
  // Balises éditoriales permises.
  allowedTags: [
    'p',
    'br',
    'h2',
    'h3',
    'h4',
    'strong',
    'em',
    'u',
    's',
    'sup',
    'sub',
    'ul',
    'ol',
    'li',
    'blockquote',
    'a',
    'figure',
    'figcaption',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'caption',
    'iframe',
  ],
  // Attributs permis par balise.
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    iframe: ['src', 'title', 'width', 'height', 'allowfullscreen', 'loading'],
    th: ['scope', 'colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  // Protocoles permis : « javascript: » et « data: » sont donc exclus.
  allowedSchemes: ['https', 'mailto', 'tel'],
  // Interdit les adresses sans protocole explicite (//domaine).
  allowProtocolRelative: false,
  // Seules les vidéos YouTube peuvent être intégrées.
  allowedIframeHostnames: ['www.youtube-nocookie.com', 'www.youtube.com'],
  // Transformations systématiques.
  transformTags: {
    // Liens : sécurité des nouvelles fenêtres.
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        // Un lien externe ne donne aucun accès à la page d'origine.
        ...(/^https:/.test(attribs['href'] ?? '')
          ? { target: '_blank', rel: 'noopener noreferrer' }
          : {}),
      },
    }),
    // Images : chargement différé pour les réseaux lents.
    img: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, alt: attribs['alt'] ?? '', loading: 'lazy' },
    }),
    // Vidéos intégrées : chargement différé.
    iframe: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: 'lazy' },
    }),
  },
};

// Renvoie un HTML sûr.
export function cleanHtml(input: string): string {
  // Application de la liste blanche.
  return sanitizeHtml(input, OPTIONS).trim();
}

// Renvoie un texte sans aucune balise.
export function cleanText(input: string): string {
  // Aucune balise ni attribut permis.
  const text = sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} });
  // Rétablit les caractères usuels échappés, l'affichage les ré-échappera.
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim();
}
