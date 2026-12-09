// PostCSS ne sert qu'à brancher Tailwind CSS 4 sur Next.js.
const config = {
  // Seul greffon : Tailwind, qui produit les classes utilisées dans le code.
  plugins: { '@tailwindcss/postcss': {} },
};

// On exporte la configuration.
export default config;
