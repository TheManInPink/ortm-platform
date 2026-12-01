// Garantit l'utilisation exclusive de pnpm : npm, yarn et bun sont refusés à l'installation.

// pnpm s'identifie dans cette variable, par exemple « pnpm/10.33.0 npm/? node/v26 ».
const agent = process.env.npm_config_user_agent ?? '';

// Tout autre gestionnaire est refusé.
if (!agent.startsWith('pnpm/')) {
  // Explication destinée au développeur.
  console.error('Ce projet utilise UNIQUEMENT pnpm. Commande : pnpm install');
  // Code d'erreur : interrompt l'installation.
  process.exit(1);
}
