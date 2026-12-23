// Format du fichier d'export de l'ancien site ortm.ml, lu par le script d'import.
// L'ancien site refuse les lectures automatiques et son outil de gestion n'est pas documenté :
// plutôt que de deviner ses pages, on demande à l'équipe de l'ORTM un export JSON dans ce format
// simple, facile à produire depuis n'importe quelle base (voir docs/runbooks/import-ancien-site.md).

// Validation.
import { z } from 'zod';

// Texte court obligatoire.
const text = (max: number) => z.string().trim().min(1, 'Champ obligatoire').max(max);

// Adresse de l'ancien site : complète (https://www.ortm.ml/...) ou chemin seul (/2024/05/...).
const legacyUrl = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine((value) => value.startsWith('/') || /^https?:\/\//.test(value), 'Adresse invalide');

// Article de l'ancien site.
export const legacyArticleSchema = z.object({
  // Adresse de l'article sur l'ancien site : elle deviendra une redirection 301.
  url: legacyUrl,
  // Titre (coupé à 180 caractères, la limite du nouveau site).
  title: text(1000),
  // Date de publication d'origine.
  publishedAt: z.iso.datetime({ offset: true }),
  // Corps HTML (assaini à l'import, comme une saisie du back-office).
  html: z.string().max(2_000_000).default(''),
  // Chapeau ; sinon le début du texte.
  excerpt: z.string().max(5000).optional(),
  // Rubriques, par nom ou par identifiant d'URL (les inconnues sont signalées, pas créées).
  categories: z.array(z.string().trim().max(120)).max(20).default([]),
  // Région, par nom ou par identifiant d'URL.
  region: z.string().trim().max(120).optional(),
  // Signature affichée.
  byline: z.string().trim().max(120).optional(),
  // Illustration à télécharger depuis l'ancien site.
  image: z
    .object({
      url: z.url({ protocol: /^https?$/ }).max(1000),
      alt: z.string().trim().max(300).optional(),
      credit: z.string().trim().max(120).optional(),
    })
    .optional(),
});

// Redirection en plus : une page de rubrique, une page fixe...
export const legacyRedirectSchema = z.object({
  // Ancienne adresse.
  from: legacyUrl,
  // Page du nouveau site.
  to: z.string().trim().startsWith('/').max(300),
});

// Enveloppe du fichier : les éléments sont vérifiés un par un, pour qu'un article mal formé
// n'empêche pas d'importer les autres.
export const legacyExportSchema = z.object({
  articles: z.array(z.unknown()).default([]),
  redirects: z.array(z.unknown()).default([]),
});

// Article validé.
export type LegacyArticle = z.output<typeof legacyArticleSchema>;
// Redirection validée.
export type LegacyRedirect = z.output<typeof legacyRedirectSchema>;

// Chemin (avec ses paramètres) d'une adresse de l'ancien site, tel que le navigateur le demandera
// au nouveau site. « https://www.ortm.ml/?p=12 » devient « /?p=12 ».
export function legacyPath(url: string): string {
  // Base fictive pour lire aussi un chemin seul.
  const parsed = new URL(url, 'https://ancien-site.invalid');
  // Chemin encodé comme le navigateur l'enverra, paramètres compris.
  return `${parsed.pathname}${parsed.search}`;
}

// Message lisible d'une erreur de validation : premier problème, avec son champ.
export function zodMessage(error: z.ZodError): string {
  // Premier problème.
  const issue = error.issues[0];
  if (!issue) return 'Données invalides';
  // Champ concerné, s'il y en a un.
  return issue.path.length > 0 ? `${issue.path.join('.')} : ${issue.message}` : issue.message;
}
