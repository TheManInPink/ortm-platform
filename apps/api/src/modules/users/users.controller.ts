// Points d'accès REST d'administration des comptes et des rôles.

// Outils NestJS.
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
// Documentation OpenAPI.
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
// Limitation de débit.
import { Throttle } from '@nestjs/throttler';
// Schémas.
import {
  createUserSchema,
  idParamSchema,
  PERMISSIONS,
  ROLE_CODES,
  rolePermissionsSchema,
  transferSuperAdminSchema,
  updateUserSchema,
  userPermissionsSchema,
  userQuerySchema,
  type CreateUserInput,
  type UpdateUserInput,
  type UserPermissionsInput,
  type UserQuery,
} from '@ortm/domain';
// Validation.
import { z } from 'zod';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Politiques d'accès.
import { CurrentActor, RequirePermissions } from '../../common/decorators.js';
// Service.
import { UsersService } from './users.service.js';

// Paramètre d'URL « code de rôle ».
const roleParamSchema = z.object({ code: z.enum(ROLE_CODES) });
// Type du paramètre id de l’URL.
type IdParam = z.output<typeof idParamSchema>;

// Contrôleur d'administration des comptes.
@ApiTags('Administration — comptes')
@ApiBearerAuth()
@Controller('admin')
export class UsersController {
  // Service injecté par NestJS.
  constructor(private readonly users: UsersService) {}

  // Liste.
  @RequirePermissions('user:read')
  @Get('users')
  @ApiOperation({ summary: 'Lister les comptes' })
  list(@Query({ schema: userQuerySchema }) query: UserQuery) {
    // Tout se passe dans le service.
    return this.users.list(query);
  }

  // Détail.
  @RequirePermissions('user:read')
  @Get('users/:id')
  @ApiOperation({ summary: 'Consulter un compte' })
  get(@Param({ schema: idParamSchema }) params: IdParam) {
    // Le service s’en occupe.
    return this.users.get(params.id);
  }

  // Création.
  @RequirePermissions('user:manage')
  @Post('users')
  @ApiOperation({ summary: 'Créer un compte et envoyer une invitation' })
  create(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: createUserSchema }) body: CreateUserInput,
  ) {
    // Le service s’en occupe.
    return this.users.create(actor, body);
  }

  // Nouvelle invitation.
  @RequirePermissions('user:manage')
  @Post('users/:id/invitation')
  @HttpCode(202)
  @ApiOperation({ summary: 'Renvoyer une invitation' })
  async reinvite(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ) {
    // On laisse le service faire le travail.
    await this.users.reinvite(actor, params.id);
    // Accusé de réception.
    return { message: 'Invitation envoyée' };
  }

  // On modifie.
  @RequirePermissions('user:manage')
  @Patch('users/:id')
  @ApiOperation({ summary: 'Modifier un compte' })
  update(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: updateUserSchema }) body: UpdateUserInput,
  ) {
    // On passe la main au service.
    return this.users.update(actor, params.id, body);
  }

  // Permissions individuelles.
  @RequirePermissions('permission:grant')
  @Put('users/:id/permissions')
  @ApiOperation({ summary: 'Remplacer les permissions individuelles' })
  setPermissions(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
    @Body({ schema: userPermissionsSchema }) body: UserPermissionsInput,
  ) {
    // Tout se passe dans le service.
    return this.users.setPermissions(actor, params.id, body);
  }

  // Suppression logique.
  @RequirePermissions('user:manage')
  @Delete('users/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Supprimer logiquement un compte' })
  async remove(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: idParamSchema }) params: IdParam,
  ): Promise<void> {
    // On passe la main au service.
    await this.users.remove(actor, params.id);
  }

  // Rôles.
  @RequirePermissions('user:read')
  @Get('roles')
  @ApiOperation({ summary: 'Lister les rôles et leurs permissions' })
  roles() {
    // Tout se passe dans le service.
    return this.users.roles();
  }

  // Catalogue des permissions.
  @RequirePermissions('user:read')
  @Get('permissions')
  @ApiOperation({ summary: 'Catalogue des permissions' })
  permissions() {
    // Forme de liste.
    return Object.entries(PERMISSIONS).map(([code, label]) => ({ code, label }));
  }

  // Permissions d'un rôle.
  @RequirePermissions('role:manage')
  @Put('roles/:code/permissions')
  @ApiOperation({ summary: 'Remplacer les permissions d’un rôle (Super-Admin)' })
  setRolePermissions(
    @CurrentActor() actor: AuthenticatedActor,
    @Param({ schema: roleParamSchema }) params: z.output<typeof roleParamSchema>,
    @Body({ schema: rolePermissionsSchema }) body: z.output<typeof rolePermissionsSchema>,
  ) {
    // Tout se passe dans le service.
    return this.users.setRolePermissions(actor, params.code, body.permissions);
  }

  // Transfert du rôle Super-Admin.
  @RequirePermissions('role:manage')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('super-admin/transfer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Transférer le rôle Super-Admin (mot de passe et code exigés)' })
  async transfer(
    @CurrentActor() actor: AuthenticatedActor,
    @Body({ schema: transferSuperAdminSchema })
    body: z.output<typeof transferSuperAdminSchema>,
  ): Promise<void> {
    // Tout se passe dans le service.
    await this.users.transferSuperAdmin(actor, body);
  }
}
