// Points d'accès REST d'authentification. L'API n'utilise AUCUN cookie :
// le futur BFF Next.js conservera les jetons dans des cookies HttpOnly de son propre domaine.

// Outils NestJS.
import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Limitation de débit renforcée.
import { Throttle } from '@nestjs/throttler';
// Schémas de validation.
import {
  changePasswordSchema,
  forgotPasswordSchema,
  idParamSchema,
  loginSchema,
  otpSchema,
  reauthSchema,
  refreshSchema,
  resetPasswordSchema,
  type LoginInput,
} from '@ortm/domain';
// Type déduit des schémas.
import type { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import { AccountSetup, CurrentActor, Public } from '../../common/decorators.js';
// Services.
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';

// Dix tentatives par minute et par adresse sur les routes sensibles.
const STRICT = { default: { limit: 10, ttl: 60_000 } };

// Contrôleur d'authentification.
@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  // Dépendances injectées.
  constructor(
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
  ) {}

  // Connexion.
  @Public()
  @Throttle(STRICT)
  @Post('login')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Se connecter par adresse électronique ou nom d’utilisateur' })
  login(@Body({ schema: loginSchema }) body: LoginInput) {
    // Délégation.
    return this.auth.login(body);
  }

  // Renouvellement.
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Renouveler les jetons (usage unique, rotation)' })
  refresh(@Body({ schema: refreshSchema }) body: z.output<typeof refreshSchema>) {
    // Délégation.
    return this.auth.refresh(body.refreshToken);
  }

  // Déconnexion.
  @AccountSetup()
  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Fermer la session courante' })
  async logout(@CurrentActor() actor: AuthenticatedActor): Promise<void> {
    // Délégation.
    await this.auth.logout(actor);
  }

  // Profil et permissions.
  @AccountSetup()
  @ApiBearerAuth()
  @Get('me')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Profil et permissions effectives' })
  me(@CurrentActor() actor: AuthenticatedActor) {
    // L'ensemble est converti en liste triée pour être sérialisable.
    return { ...actor, permissions: [...actor.permissions].sort() };
  }

  // Changement de mot de passe.
  @AccountSetup()
  @ApiBearerAuth()
  @Throttle(STRICT)
  @Post('password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Changer son mot de passe' })
  async changePassword(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: changePasswordSchema }) body: z.output<typeof changePasswordSchema>,
  ): Promise<void> {
    // Délégation.
    await this.auth.changePassword(actor, body.currentPassword, body.newPassword);
  }

  // Mot de passe oublié.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  @HttpCode(202)
  @ApiOperation({ summary: 'Demander un lien de réinitialisation' })
  async forgot(
    @Body({ schema: forgotPasswordSchema }) body: z.output<typeof forgotPasswordSchema>,
  ) {
    // Délégation.
    await this.auth.forgotPassword(body.email);
    // Réponse identique que le compte existe ou non.
    return { message: 'Si un compte existe, un courriel vient d’être envoyé.' };
  }

  // Réinitialisation ou activation.
  @Public()
  @Throttle(STRICT)
  @Post('password/reset')
  @HttpCode(204)
  @ApiOperation({ summary: 'Choisir un mot de passe avec un lien reçu par courriel' })
  async reset(
    @Body({ schema: resetPasswordSchema }) body: z.output<typeof resetPasswordSchema>,
  ): Promise<void> {
    // Délégation.
    await this.auth.resetPassword(body.token, body.newPassword);
  }

  // Sessions ouvertes.
  @AccountSetup()
  @ApiBearerAuth()
  @Get('sessions')
  @ApiOperation({ summary: 'Lister ses sessions ouvertes' })
  sessions(@CurrentActor() actor: AuthenticatedActor) {
    // Délégation.
    return this.auth.sessions(actor);
  }

  // Fermeture d'une session.
  @AccountSetup()
  @ApiBearerAuth()
  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Fermer une de ses sessions' })
  async revoke(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: z.output<typeof idParamSchema>,
  ): Promise<void> {
    // Délégation.
    await this.auth.revokeOwnSession(actor, params.id);
  }

  // Historique de connexion.
  @AccountSetup()
  @ApiBearerAuth()
  @Get('login-history')
  @ApiOperation({ summary: 'Historique de ses connexions' })
  history(@CurrentActor() actor: AuthenticatedActor) {
    // Délégation.
    return this.auth.loginHistory(actor);
  }

  // Préparation de la MFA.
  @AccountSetup()
  @ApiBearerAuth()
  @Post('mfa/setup')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Préparer la double authentification' })
  setupMfa(@CurrentActor() actor: AuthenticatedActor) {
    // Délégation.
    return this.mfa.setup(actor);
  }

  // Activation de la MFA.
  @AccountSetup()
  @ApiBearerAuth()
  @Throttle(STRICT)
  @Post('mfa/enable')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Activer la double authentification' })
  enableMfa(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: otpSchema }) body: z.output<typeof otpSchema>,
  ) {
    // Délégation.
    return this.mfa.enable(actor, body.otp);
  }

  // Désactivation de la MFA.
  @AccountSetup()
  @ApiBearerAuth()
  @Throttle(STRICT)
  @Post('mfa/disable')
  @HttpCode(204)
  @ApiOperation({ summary: 'Désactiver la double authentification' })
  async disableMfa(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: reauthSchema }) body: z.output<typeof reauthSchema>,
  ): Promise<void> {
    // Délégation.
    await this.mfa.disable(actor, body.password, body.otp);
  }
}
