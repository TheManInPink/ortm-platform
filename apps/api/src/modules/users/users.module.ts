// Module des comptes.

// Outil NestJS.
import { Module } from '@nestjs/common';
// Authentification.
import { AuthModule } from '../auth/auth.module.js';
// Contrôleur.
import { UsersController } from './users.controller.js';
// Service.
import { UsersService } from './users.service.js';

// Déclaration du module.
@Module({
  // Dépend de l'authentification (invitations, MFA).
  imports: [AuthModule],
  // Points d'accès.
  controllers: [UsersController],
  // Service.
  providers: [UsersService],
})
export class UsersModule {}
