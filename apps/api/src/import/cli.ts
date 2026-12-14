// Script d'import de l'ancien site ortm.ml.
// Utilisation (depuis la racine du dépôt) :
//   pnpm import:ancien-site --source export.json --dry-run
//   pnpm import:ancien-site --source export.json --auteur admin
// Le mode --dry-run affiche ce qui serait fait sans rien écrire ni télécharger. Les erreurs et
// les avertissements vont dans un journal JSON Lines (une ligne par problème).
// Mode d'emploi complet : docs/runbooks/import-ancien-site.md.

// Métadonnées d'injection, comme dans main.ts.
import 'reflect-metadata';
// Fichiers.
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
// Chemins.
import { dirname, resolve } from 'node:path';
// Lecture des options de la ligne de commande.
import { parseArgs } from 'node:util';
// Validation, pour régler la langue des messages.
import { z } from 'zod';
// Fabrique de contexte NestJS (sans serveur HTTP).
import { NestFactory } from '@nestjs/core';
// Configuration.
import { loadEnv } from '../config/env.js';
// Accès à la base.
import { PrismaService } from '../infra/prisma.service.js';
// Module et service d'import.
import { ImportModule } from './import.module.js';
import { LegacyImportService, type JournalEntry } from './legacy-import.service.js';

// Racine du dépôt (dist/import/cli.js est trois dossiers plus bas que apps/api).
const ROOT = resolve(import.meta.dirname, '../../../..');

// Aide affichée par --aide.
const HELP = `Import de l'ancien site ortm.ml

Options :
  --source <fichier>        Fichier d'export JSON (obligatoire)
  --dry-run                 Affiche ce qui serait fait, sans rien écrire ni télécharger
  --auteur <identifiant>    Compte auteur des articles importés (nom d'utilisateur ou courriel)
  --journal <fichier>       Journal des erreurs (par défaut .local/import/journal-<date>.jsonl)
  --domaine-images <nom>    Domaine permis pour les illustrations (répétable, ortm.ml par défaut)
  --sans-images             Ne télécharge pas les illustrations
  --limite <n>              Ne traite que les n premiers articles
  --aide                    Affiche ce message`;

// Messages de validation en français dans le journal.
z.config(z.locales.fr());

// Lance le script et renvoie le code de sortie.
async function main(): Promise<number> {
  // Options de la ligne de commande (inconnues refusées).
  const { values } = parseArgs({
    options: {
      source: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      auteur: { type: 'string' },
      journal: { type: 'string' },
      'domaine-images': { type: 'string', multiple: true },
      'sans-images': { type: 'boolean', default: false },
      limite: { type: 'string' },
      aide: { type: 'boolean', default: false },
    },
  });
  // Aide.
  if (values.aide) {
    console.log(HELP);
    return 0;
  }
  // Source obligatoire.
  if (!values.source) {
    console.error('Indiquez le fichier d’export avec --source (voir --aide).');
    return 1;
  }
  // Limite éventuelle.
  const limit = values.limite ? Number(values.limite) : null;
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    console.error('--limite attend un nombre entier positif.');
    return 1;
  }
  // Fichier d'export, lu en JSON.
  const source: unknown = JSON.parse(readFileSync(resolve(values.source), 'utf8'));
  // Journal des erreurs, créé au premier problème.
  const journalPath = resolve(
    values.journal ??
      resolve(
        ROOT,
        '.local/import',
        `journal-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`,
      ),
  );
  let journalLines = 0;
  const journal = (entry: JournalEntry) => {
    // Dossier du journal.
    if (journalLines === 0) mkdirSync(dirname(journalPath), { recursive: true });
    // Une ligne JSON par problème, avec l'heure.
    appendFileSync(
      journalPath,
      `${JSON.stringify({ date: new Date().toISOString(), ...entry })}\n`,
    );
    journalLines += 1;
  };
  // Configuration : aucune tâche ni file sur ce processus.
  const env = loadEnv({
    ...process.env,
    JOBS_ENABLED: 'false',
    QUEUE_WORKERS_ENABLED: 'false',
  });
  // Contexte NestJS sans serveur, avec seulement les erreurs et avertissements du cadriciel.
  const app = await NestFactory.createApplicationContext(ImportModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    // Compte auteur, cherché par nom d'utilisateur ou par courriel.
    let authorId: string | null = null;
    if (values.auteur) {
      const identifier = values.auteur.trim().toLowerCase();
      const author = await app.get(PrismaService).client.user.findFirst({
        where: { OR: [{ username: identifier }, { email: identifier }], deletedAt: null },
        select: { id: true, displayName: true },
      });
      if (!author) {
        console.error(`Compte introuvable : ${values.auteur}`);
        return 1;
      }
      authorId = author.id;
      console.log(`Auteur des articles : ${author.displayName}`);
    }
    // En-tête.
    console.log(values['dry-run'] ? 'Mode --dry-run : rien ne sera écrit.' : 'Import réel.');
    // Passage complet.
    const report = await app.get(LegacyImportService).run(source, {
      dryRun: values['dry-run'],
      authorId,
      imageHosts: values['domaine-images'] ?? ['ortm.ml'],
      withImages: !values['sans-images'],
      limit,
      log: (line) => console.log(line),
      journal,
    });
    // Bilan lisible.
    const verb = values['dry-run'] ? 'à créer' : 'créés';
    console.log('\nBilan');
    console.log(
      `  Articles     : ${report.articles.created} ${verb}, ${report.articles.skipped} ignorés, ${report.articles.failed} en erreur`,
    );
    console.log(
      `  Redirections : ${report.redirects.created} ${verb}, ${report.redirects.skipped} ignorées, ${report.redirects.failed} en erreur`,
    );
    if (!values['dry-run'])
      console.log(
        `  Illustrations : ${report.images.downloaded} importées, ${report.images.failed} en échec`,
      );
    console.log(`  Avertissements : ${report.warnings}`);
    console.log(journalLines > 0 ? `\nJournal : ${journalPath}` : '\nAucun problème noté.');
    // Code 1 s'il y a eu au moins une erreur : un script appelant le voit.
    return report.articles.failed + report.redirects.failed > 0 ? 1 : 0;
  } finally {
    // Fermeture propre des connexions.
    await app.close();
  }
}

// Exécution, avec un message clair en cas d'erreur fatale (fichier illisible, base absente...).
main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
