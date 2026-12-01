// Module d'authentification.

// Outil NestJS.
import { Module } from '@nestjs/common';
// Contrôleur.
import { AuthController } from './auth.controller.js';
// Services.
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

// Déclaration du module.
@Module({
  // Points d'accès.
  controllers: [AuthController],
  // Services internes.
  providers: [AuthService, MfaService, PasswordService, TokenService],
  // Services utilisés par d'autres modules.
  exports: [AuthService, MfaService],
})
export class AuthModule {}
