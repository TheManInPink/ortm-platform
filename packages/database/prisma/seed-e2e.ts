// Données du parcours Playwright du back-office (apps/admin-e2e) : on vide les contenus, puis on
// crée trois comptes, un par rôle du circuit éditorial.
// Ce script EFFACE des données : il refuse toute base dont le nom ne finit pas par « _test ».
// Lancement (fait par tools/e2e-api.mjs, après prisma/seed.ts qui crée les rôles) :
//   PRISMA_DATABASE_URL=... E2E_PASSWORD=... pnpm exec tsx prisma/seed-e2e.ts

// Hachage Argon2id.
import { hash } from '@node-rs/argon2';
// Fabrique de client.
import { createPrismaClient } from '../src/index.js';

// Base visée et mot de passe commun des comptes.
const url = process.env['PRISMA_DATABASE_URL'];
const password = process.env['E2E_PASSWORD'];
// Configuration obligatoire.
if (!url || !password) throw new Error('PRISMA_DATABASE_URL et E2E_PASSWORD sont requis');
// Garde-fou : seulement une base de test.
if (!new URL(url).pathname.endsWith('_test'))
  throw new Error('Ce script vide la base : son nom doit finir par « _test »');

// Comptes du parcours [nom d'utilisateur, rôle, nom affiché, mot de passe provisoire].
// La journaliste a un mot de passe provisoire : le parcours passe par l'écran obligatoire.
// L'administratrice n'a pas encore la double authentification : l'API l'exigera.
const ACCOUNTS: [username: string, role: string, displayName: string, provisional: boolean][] = [
  ['e2e.journaliste', 'JOURNALISTE', 'Awa Traoré', true],
  ['e2e.editeur', 'EDITEUR', 'Moussa Keïta', false],
  ['e2e.admin', 'ADMIN', 'Fatoumata Diarra', false],
];

// Client.
const prisma = createPrismaClient({ url, maxConnections: 2 });
try {
  // Tables vidées d'un coup, comme dans les tests de l'API (TRUNCATE passe outre les
  // protections ligne à ligne du journal d'audit).
  await prisma.$executeRawUnsafe(
    'TRUNCATE audit_logs, live_events, idempotency_keys, newsletter_subscribers, redirects, communiques, institutional_documents, newscasts, episodes RESTART IDENTITY',
  );
  // Articles, puis médias, puis comptes (sauf le Super-Admin) : l'ordre suit les clés étrangères.
  await prisma.article.deleteMany();
  await prisma.mediaAsset.deleteMany();
  await prisma.user.deleteMany({ where: { superAdminSlot: null } });
  // Empreinte commune.
  const passwordHash = await hash(password);
  // Chaque compte.
  for (const [username, role, displayName, provisional] of ACCOUNTS)
    await prisma.user.create({
      data: {
        username,
        email: `${username}@ortm.test`,
        displayName,
        passwordHash,
        status: 'ACTIF',
        mustChangePassword: provisional,
        role: { connect: { code: role } },
      },
    });
  // Confirmation sans mot de passe.
  console.log('Comptes du parcours prêts.');
} finally {
  // Fermeture.
  await prisma.$disconnect();
}
