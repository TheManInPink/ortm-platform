// Module des articles.

// Outil NestJS.
import { Module } from '@nestjs/common';
// Modules utilisés.
import { MediaModule } from '../media/media.module.js';
import { SettingsModule } from '../settings/settings.module.js';
// Contrôleurs.
import { AdminArticlesController, PublicArticlesController } from './articles.controller.js';
// Service.
import { ArticlesService } from './articles.service.js';

// Déclaration du module.
@Module({
  // Illustrations et règles éditoriales.
  imports: [MediaModule, SettingsModule],
  // Points d'accès.
  controllers: [PublicArticlesController, AdminArticlesController],
  // Service.
  providers: [ArticlesService],
  // Utilisé par l'accueil, GraphQL et les tâches planifiées.
  exports: [ArticlesService],
})
export class ArticlesModule {}
