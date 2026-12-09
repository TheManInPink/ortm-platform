// Configuration ESLint du site public.

// Règles de Next.js (images, liens, scripts) et des Core Web Vitals.
import nextPlugin from '@next/eslint-plugin-next';
// Greffon Nx : réglages React prêts à l'emploi.
import nx from '@nx/eslint-plugin';
// Règles d'accessibilité du JSX (version qui accepte ESLint 10).
import jsxA11y from 'eslint-plugin-jsx-a11y-x';
// Règles communes du monorepo (dont les frontières entre projets), et la règle propre aux
// fronts qui leur interdit d'importer la base de données.
import baseConfig, { frontendRestrictions } from '../../eslint.config.mjs';

// Liste de configurations appliquées dans l'ordre.
const eslintConfig = [
  // Socle commun.
  ...baseConfig,
  // React et TypeScript : règles des hooks et des imports.
  ...nx.configs['flat/react-typescript'],
  // Next.js, avec les règles qui protègent les performances de chargement.
  nextPlugin.configs['core-web-vitals'],
  // Accessibilité : texte alternatif, rôles ARIA, libellés...
  jsxA11y.configs.recommended,
  // Jamais d'accès direct à la base depuis un front.
  frontendRestrictions,
  {
    // Fichiers produits par Next.js.
    ignores: ['.next/**/*', 'next-env.d.ts', '**/out-tsc'],
  },
];

// On exporte la configuration.
export default eslintConfig;
