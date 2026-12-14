// Outils du parcours de rédaction (vraie API) : comptes, connexion et remise à zéro des données.

// Exécution d'une commande.
import { execSync } from 'node:child_process';
// Construction de chemins.
import { join } from 'node:path';
// Outils de Playwright.
import { expect, type Page } from '@playwright/test';

// Racine du dépôt (les fichiers de test sont compilés en CommonJS : __dirname existe).
const root = join(__dirname, '..', '..', '..', '..');

// Mot de passe des comptes, fixé dans playwright.config.mts.
export function e2ePassword(): string {
  // Sans cette variable, les tests ne connaîtraient pas les mots de passe.
  const password = process.env['E2E_PASSWORD'];
  if (!password)
    throw new Error('E2E_PASSWORD manque : lancez les tests avec playwright.config.mts');
  return password;
}

// Comptes créés par packages/database/prisma/seed-e2e.ts.
export const ACCOUNTS = {
  journaliste: { username: 'e2e.journaliste', name: 'Awa Traoré' },
  editeur: { username: 'e2e.editeur', name: 'Moussa Keïta' },
  admin: { username: 'e2e.admin', name: 'Fatoumata Diarra' },
  regie: { username: 'e2e.regie', name: 'Bakary Coulibaly' },
} as const;

// Question posée avant de quitter une page modifiée (même texte que dans l'application).
export const LEAVE_MESSAGE =
  'Vous avez des modifications non enregistrées. Voulez-vous vraiment quitter cette page ?';

// Image PNG de 1 × 1 pixel, assez vraie pour l'API, qui vérifie le contenu du fichier.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

// Vide les contenus et recrée les comptes du parcours (l'API reste démarrée).
export function resetData(): void {
  // Même script que celui qui démarre l'API, en mode « données seulement ».
  execSync('node tools/e2e-api.mjs --donnees', { cwd: root, stdio: 'pipe' });
}

// Connexion par le formulaire. Le code est demandé seulement si l'API l'exige.
export async function login(page: Page, username: string, password: string, code?: string) {
  // Page de connexion.
  await page.goto('/connexion');
  await page.getByLabel('Adresse électronique ou nom d’utilisateur').fill(username);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  // Deuxième étape : code de vérification ou code de secours.
  if (code) {
    await page.getByLabel('Code de vérification').fill(code);
    await page.getByRole('button', { name: 'Valider le code' }).click();
  }
  // La page de connexion est quittée.
  await expect(page).not.toHaveURL(/\/connexion/);
}

// Déconnexion par le bouton de la barre.
export async function logout(page: Page) {
  // Bouton, puis retour à la connexion.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion$/);
}

// PDF minimal, reconnu comme tel par l'API (qui lit le début du fichier).
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

// Requête forgée depuis la page elle-même, avec le vrai jeton anti-CSRF de la session : elle
// passe donc toutes les protections du BFF, et c'est l'API qui doit refuser ce qui est interdit.
// Playwright lit le cookie HttpOnly du jeton ; un vrai script de la page, lui, ne le pourrait pas.
export async function forge(
  page: Page,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<{ status: number; code: string | undefined }> {
  // Jeton anti-CSRF de la session.
  const cookies = await page.context().cookies();
  const csrf = cookies.find((cookie) => cookie.name === '__Host-ortm-csrf')?.value ?? '';
  // Envoi par fetch dans la page : même origine, mêmes cookies.
  return page.evaluate(
    async ({ method, path, body, csrf }) => {
      const response = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      // Code d'erreur éventuel de l'API.
      const data = (await response.json().catch(() => null)) as { code?: string } | null;
      return { status: response.status, code: data?.code };
    },
    { method, path, body, csrf },
  );
}
