// Accès unique à la base de données.

// Outils NestJS.
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
// Fabrique et types Prisma.
import { createPrismaClient, type Prisma, type PrismaClient } from '@ortm/database';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Client utilisable à l'intérieur ou à l'extérieur d'une transaction.
export type Db = PrismaClient | Prisma.TransactionClient;

// Service partagé par tous les modules.
@Injectable()
export class PrismaService implements OnModuleDestroy {
  // Client Prisma.
  readonly client: PrismaClient;

  // Crée le client ; la connexion réelle est ouverte à la première requête.
  constructor(@Inject(ENV) env: Env) {
    // Paramètres issus de la configuration.
    this.client = createPrismaClient({
      url: env.DATABASE_URL,
      maxConnections: env.DATABASE_POOL_SIZE,
    });
  }

  // Exécute plusieurs écritures de façon atomique.
  transaction<T>(callback: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    // Tout réussit ou tout est annulé.
    return this.client.$transaction(callback);
  }

  // Ferme proprement les connexions à l'arrêt.
  async onModuleDestroy(): Promise<void> {
    // Libération du groupe de connexions.
    await this.client.$disconnect();
  }
}
