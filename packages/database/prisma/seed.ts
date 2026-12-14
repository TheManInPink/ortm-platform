// Peuplement idempotent : peut être relancé sans créer de doublon ni écraser les modifications.

// Hachage Argon2id des mots de passe.
import { hash } from '@node-rs/argon2';
// Catalogue des permissions et des rôles.
import { PERMISSIONS, ROLES, slugify } from '@ortm/domain';
// Fabrique de client Prisma.
import { createPrismaClient } from '../src/index.js';
// Données de référence.
import {
  CATEGORIES,
  CHANNELS,
  DISTRICT,
  NEWSCAST_SLOTS,
  PROGRAMS,
  REGIONS,
  SETTINGS,
} from './reference-data.js';

// Adresse de la base visée (celle des tests peut être imposée).
const url = process.env['PRISMA_DATABASE_URL'] ?? process.env['DATABASE_URL'];
// Arrêt immédiat si la configuration est absente.
if (!url) throw new Error('DATABASE_URL absente : lancez « pnpm env:setup »');
// Client de base de données.
const prisma = createPrismaClient({ url, maxConnections: 2 });

// Enregistre les permissions et les rôles.
async function seedAccessControl(): Promise<void> {
  // Permissions déjà en base avant ce passage : les autres sont nouvelles.
  const known = new Set(
    (await prisma.permission.findMany({ select: { code: true } })).map(({ code }) => code),
  );
  // Chaque permission du catalogue.
  for (const [code, label] of Object.entries(PERMISSIONS))
    // Création, ou mise à jour du seul libellé.
    await prisma.permission.upsert({
      where: { code },
      create: { code, label },
      update: { label },
    });
  // Chaque rôle.
  for (const role of ROLES) {
    // Recherche un rôle déjà enregistré.
    const existing = await prisma.role.findUnique({
      where: { code: role.code },
    });
    // Création avec ses permissions par défaut.
    if (!existing)
      await prisma.role.create({
        data: {
          code: role.code,
          label: role.label,
          rank: role.rank,
          assignable: role.assignable,
          permissions: {
            create: role.permissions.map((permissionCode) => ({
              permissionCode,
            })),
          },
        },
      });
    // Rôle existant : le Super-Admin reçoit toujours tout le catalogue. Les autres rôles ne
    // reçoivent que les permissions apparues dans ce passage et prévues pour eux par défaut :
    // une permission retirée à la main dans le back-office ne revient jamais toute seule.
    else {
      const added =
        role.code === 'SUPER_ADMIN'
          ? role.permissions
          : role.permissions.filter((permissionCode) => !known.has(permissionCode));
      await prisma.rolePermission.createMany({
        data: added.map((permissionCode) => ({
          roleId: existing.id,
          permissionCode,
        })),
        skipDuplicates: true,
      });
    }
  }
}

// Enregistre les référentiels éditoriaux.
async function seedReferences(): Promise<void> {
  // Catégories, dans l'ordre de la liste.
  for (const [position, name] of CATEGORIES.entries())
    await prisma.category.upsert({
      where: { slug: slugify(name) },
      create: { name, slug: slugify(name), position },
      update: {},
    });
  // Régions, dans l'ordre alphabétique de la liste.
  for (const [position, [name, capital]] of REGIONS.entries())
    await prisma.region.upsert({
      where: { slug: slugify(name) },
      create: { name, slug: slugify(name), capital, position },
      update: {},
    });
  // District de Bamako, en dernière position.
  await prisma.region.upsert({
    where: { slug: slugify(DISTRICT) },
    create: {
      name: DISTRICT,
      slug: slugify(DISTRICT),
      type: 'DISTRICT',
      capital: 'Bamako',
      position: REGIONS.length,
    },
    update: {},
  });
  // Chaînes.
  for (const [position, [code, name, slug, type, websiteUrl]] of CHANNELS.entries())
    await prisma.channel.upsert({
      where: { code },
      create: { code, name, slug, type, websiteUrl, position },
      update: {},
    });
  // Créneaux des journaux télévisés.
  for (const [position, [slug, label, time, channel]] of NEWSCAST_SLOTS.entries())
    await prisma.newscastSlot.upsert({
      where: { slug },
      create: {
        slug,
        label,
        time,
        position,
        channel: { connect: { code: channel } },
      },
      update: {},
    });
  // Émissions.
  for (const [position, program] of PROGRAMS.entries())
    await prisma.program.upsert({
      where: { slug: slugify(program.title) },
      create: {
        title: program.title,
        slug: slugify(program.title),
        position,
        hostName: program.host ?? null,
        isSport: program.sport ?? false,
        status: 'PUBLIE',
        channel: { connect: { code: program.channel } },
        // La région n'est reliée que si elle est connue.
        ...(program.region ? { region: { connect: { slug: slugify(program.region) } } } : {}),
      },
      update: {},
    });
  // Paramètres : jamais écrasés s'ils existent déjà.
  for (const [key, value] of Object.entries(SETTINGS))
    await prisma.setting.upsert({
      where: { key },
      // Une valeur « null » JSON est encapsulée pour rester distincte de l'absence de ligne.
      create: { key, value: { value } },
      update: {},
    });
}

// Crée le Super-Admin initial s'il n'en existe aucun.
async function seedSuperAdmin(): Promise<void> {
  // Un seul titulaire est possible.
  const current = await prisma.user.findFirst({
    where: { superAdminSlot: true },
  });
  // Rien à faire s'il existe.
  if (current) return;
  // Identifiants fournis par l'environnement.
  const email = process.env['SEED_ADMIN_EMAIL']?.toLowerCase();
  // Nom d'utilisateur.
  const username = process.env['SEED_ADMIN_USERNAME']?.toLowerCase();
  // Mot de passe initial.
  const password = process.env['SEED_ADMIN_PASSWORD'];
  // Refus d'un compte par défaut connu de tous.
  if (!email || !username || !password || password.length < 12)
    throw new Error(
      'SEED_ADMIN_EMAIL, SEED_ADMIN_USERNAME et SEED_ADMIN_PASSWORD (12 caractères) sont requis',
    );
  // On crée le compte.
  await prisma.user.create({
    data: {
      email,
      username,
      displayName: 'Super-Admin ORTM',
      passwordHash: await hash(password),
      status: 'ACTIF',
      superAdminSlot: true,
      // Le mot de passe initial doit être remplacé à la première connexion.
      mustChangePassword: true,
      role: { connect: { code: 'SUPER_ADMIN' } },
    },
  });
}

// Exécution ordonnée.
try {
  // Droits d'accès.
  await seedAccessControl();
  // Référentiels.
  await seedReferences();
  // Compte initial.
  await seedSuperAdmin();
  // Confirmation sans donnée sensible.
  console.log('Peuplement terminé.');
} finally {
  // On ferme les connexions dans tous les cas.
  await prisma.$disconnect();
}
