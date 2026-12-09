// Comptes de DÉMONSTRATION pour le développement local et Postman. Refusé hors environnement local.

// Hachage Argon2id.
import { hash } from '@node-rs/argon2';
// Fabrique de client.
import { createPrismaClient } from '../src/index.js';

// Adresse de la base.
const url = process.env['DATABASE_URL'];
// Mot de passe commun, généré par « pnpm env:setup ».
const password = process.env['DEMO_PASSWORD'];
// Configuration obligatoire.
if (!url || !password) throw new Error('DATABASE_URL et DEMO_PASSWORD sont requis');
// Garde-fou : jamais en production ni sur une base distante.
if (
  process.env['NODE_ENV'] === 'production' ||
  !['127.0.0.1', 'localhost'].includes(new URL(url).hostname)
)
  throw new Error('Les comptes de démonstration sont réservés à une base locale');

// Comptes créés [nom d'utilisateur, rôle, nom affiché].
const ACCOUNTS: [username: string, role: string, displayName: string][] = [
  ['demo.journaliste', 'JOURNALISTE', 'Journaliste de démonstration'],
  ['demo.editeur', 'EDITEUR', 'Éditeur de démonstration'],
  ['demo.admin', 'ADMIN', 'Administrateur de démonstration'],
];

// Client.
const prisma = createPrismaClient({ url, maxConnections: 2 });
try {
  // Empreinte commune.
  const passwordHash = await hash(password);
  // Chaque compte.
  for (const [username, role, displayName] of ACCOUNTS)
    // Création ou remise en état.
    await prisma.user.upsert({
      where: { username },
      create: {
        username,
        email: `${username}@ortm.local`,
        displayName,
        passwordHash,
        status: 'ACTIF',
        role: { connect: { code: role } },
      },
      update: { passwordHash, status: 'ACTIF', failedLogins: 0, lockedUntil: null },
    });
  // Confirmation sans mot de passe.
  console.log('Comptes de démonstration prêts (mot de passe : DEMO_PASSWORD dans .env).');
} finally {
  // Fermeture.
  await prisma.$disconnect();
}
