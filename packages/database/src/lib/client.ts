// Création du client Prisma 7 : la connexion passe par le pilote JavaScript « pg ».

// Adaptateur PostgreSQL officiel.
import { PrismaPg } from '@prisma/adapter-pg';
// Client généré à partir du schéma.
import { PrismaClient } from '../generated/prisma/client.js';

// Options de connexion.
export interface DatabaseOptions {
  // Chaîne de connexion PostgreSQL.
  url: string;
  // Nombre maximal de connexions simultanées (faible sur les offres gratuites).
  maxConnections?: number;
}

// Construit un client prêt à l'emploi.
export function createPrismaClient(options: DatabaseOptions): PrismaClient {
  // Configure le regroupement de connexions.
  const adapter = new PrismaPg({
    // Adresse de la base.
    connectionString: options.url,
    // Taille du groupe de connexions.
    max: options.maxConnections ?? 10,
    // Échec rapide si la base ne répond pas.
    connectionTimeoutMillis: 10_000,
    // Interrompt une requête anormalement longue.
    statement_timeout: 15_000,
  });
  // Instancie le client.
  return new PrismaClient({ adapter });
}
