// Module d'infrastructure, disponible dans toute l'application.

// Outils NestJS.
import { Global, Module, type DynamicModule } from '@nestjs/common';
// Configuration.
import { ENV, type Env } from '../config/env.js';
// Services techniques.
import { AntivirusService } from './antivirus.service.js';
import { AuditService } from './audit.service.js';
import { ErrorReporterService } from './error-reporter.service.js';
import { ImageService } from './image.service.js';
import { MailService } from './mail.service.js';
import { PrismaService } from './prisma.service.js';
import { QueueService } from './queue.service.js';
import { RevalidationService } from './revalidation.service.js';
import { StorageService } from './storage.service.js';

// Module global : inutile de l'importer dans chaque module métier.
@Global()
@Module({})
export class InfraModule {
  // Construit le module à partir d'une configuration validée.
  static forRoot(env: Env): DynamicModule {
    // Services fournis et exportés.
    const services = [
      PrismaService,
      AuditService,
      MailService,
      StorageService,
      RevalidationService,
      // Étape 7 : images, antivirus et file de tâches.
      ImageService,
      AntivirusService,
      QueueService,
      // Étape 8 : signalement des erreurs.
      ErrorReporterService,
    ];
    // Définition dynamique.
    return {
      module: InfraModule,
      providers: [{ provide: ENV, useValue: env }, ...services],
      exports: [ENV, ...services],
    };
  }
}
