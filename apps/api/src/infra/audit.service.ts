// Journal d'audit : qui a fait quoi, quand et depuis où.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Types Prisma.
import type { Prisma } from '@ortm/database';
// Contexte de requête.
import { currentContext } from '../common/request-context.js';
// Accès à la base.
import { PrismaService, type Db } from './prisma.service.js';

// Entrée à consigner.
export interface AuditEntry {
  // Action, par exemple « article.publier ».
  action: string;
  // Type d'objet.
  entityType: string;
  // Identifiant de l'objet.
  entityId?: string | null;
  // Détails, sans mot de passe, jeton ni donnée sensible.
  details?: Prisma.InputJsonValue;
  // Auteur explicite (connexion) ; par défaut l'acteur de la requête.
  actorId?: string | null;
}

// Service d'audit.
@Injectable()
export class AuditService {
  // NestJS nous fournit le service.
  constructor(private readonly prisma: PrismaService) {}

  // Ajoute une entrée, si possible dans la transaction de l'action auditée.
  async record(entry: AuditEntry, db: Db = this.prisma.client): Promise<void> {
    // Contexte courant.
    const context = currentContext();
    // Écriture en base.
    await db.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        ...(entry.details === undefined ? {} : { details: entry.details }),
        // « undefined » signifie « acteur courant » ; « null » signifie « tâche automatique ».
        actorId: entry.actorId === undefined ? (context?.actor?.id ?? null) : entry.actorId,
        ip: context?.ip ?? null,
        requestId: context?.requestId ?? null,
      },
    });
  }
}
