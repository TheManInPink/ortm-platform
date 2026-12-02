// Transforme les diagrammes Mermaid de docs/conception/mermaid en images PNG pour le rapport LaTeX,
// et regroupe les sources dans docs/conception/diagrammes.md (affiché tel quel par GitHub).
// Le rendu utilise Microsoft Edge ou Chrome déjà installé : rien n'est téléchargé en plus.
// Utilisation : pnpm diagrams

// Lancement de la CLI Mermaid.
import { spawnSync } from 'node:child_process';
// Fichiers.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
// Chemins.
import { resolve } from 'node:path';

// Dossiers utiles.
const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'docs/conception/mermaid');
const images = resolve(root, 'docs/rapport-latex/figures');
mkdirSync(images, { recursive: true });

// On cherche un navigateur installé, dans l'ordre de préférence.
const browsers = [
  process.env.MERMAID_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);
const browser = browsers.find((path) => existsSync(path));
// Sans navigateur, on s'arrête avec une explication.
if (!browser) throw new Error('Aucun navigateur trouvé : définissez MERMAID_BROWSER.');

// Réglages de Puppeteer (navigateur local, sans bac à sable sous Linux en CI).
const puppeteerConfig = resolve(images, '.puppeteer.json');
writeFileSync(puppeteerConfig, JSON.stringify({ executablePath: browser, args: ['--no-sandbox'] }));

// Sources, dans l'ordre de leur numéro.
const files = readdirSync(source)
  .filter((name) => name.endsWith('.mmd'))
  .sort();
// Le document Markdown est reconstruit à chaque fois.
let markdown = `# Diagrammes de conception\n\nCes diagrammes sont générés à partir des fichiers de \`docs/conception/mermaid\`. Pour les modifier, on change le fichier \`.mmd\` puis on lance \`pnpm diagrams\`.\n`;

// Chaque diagramme.
for (const name of files) {
  // Contenu.
  const code = readFileSync(resolve(source, name), 'utf8');
  // Le titre est la première ligne de commentaire.
  const title = /^%%\s*(.+)$/m.exec(code)?.[1] ?? name;
  // Ajout au Markdown.
  markdown += `\n## ${title}\n\n\`\`\`mermaid\n${code.trim()}\n\`\`\`\n`;
  // Rendu en PNG, fond blanc, assez grand pour l'impression.
  const result = spawnSync(
    'pnpm',
    [
      'dlx',
      '@mermaid-js/mermaid-cli@11',
      '-i',
      resolve(source, name),
      '-o',
      resolve(images, name.replace('.mmd', '.png')),
      '-b',
      'white',
      '-s',
      '2',
      '-p',
      puppeteerConfig,
    ],
    // Le navigateur est fourni : Puppeteer ne doit rien télécharger.
    {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, PUPPETEER_SKIP_DOWNLOAD: 'true' },
    },
  );
  // Arrêt à la première erreur.
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Écriture du document.
writeFileSync(resolve(root, 'docs/conception/diagrammes.md'), markdown);
// Résumé.
console.log(`${files.length} diagrammes rendus dans ${images}`);
