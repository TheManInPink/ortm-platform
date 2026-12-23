// Module minimal du script d'import : la base, le stockage et les services des médias et des
// redirections, sans serveur HTTP, sans GraphQL et sans tâche planifiée.

// Outils NestJS.
import { Module, type DynamicModule } from '@nestjs/common';
// Configuration.
import type { Env } from '../config/env.js';
// Infrastructure (base, stockage, images, audit...).
import { InfraModule } from '../infra/infra.module.js';
// Médias (illustrations) et site (redirections).
import { MediaModule } from '../modules/media/media.module.js';
import { SiteModule } from '../modules/site/site.module.js';
// Service d'import.
import { LegacyImportService } from './legacy-import.service.js';

// Module du script.
@Module({})
export class ImportModule {
  // Construit le module à partir d'une configuration validée.
  static forRoot(env: Env): DynamicModule {
    return {
      module: ImportModule,
      imports: [InfraModule.forRoot(env), MediaModule, SiteModule],
      providers: [LegacyImportService],
    };
  }
}
