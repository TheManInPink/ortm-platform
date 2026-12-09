// Gestion des comptes, des rôles et des permissions, sans élévation de privilèges possible.

// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Règles et types du domaine.
import {
  canManageRank,
  forbiddenGrants,
  type CreateUserInput,
  type PermissionCode,
  type UpdateUserInput,
  type UserPermissionsInput,
  type UserQuery,
} from '@ortm/domain';
// Types Prisma.
import type { Prisma } from '@ortm/database';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Erreurs.
import { badRequest, conflict, forbidden, notFound } from '../../common/errors.js';
// Pagination.
import { pageArgs, toPage } from '../../common/pagination.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
// Authentification.
import { AuthService, INVITE_TTL_MS } from '../auth/auth.service.js';
import { MfaService } from '../auth/mfa.service.js';

// Champs exposés : ni empreinte de mot de passe, ni secret MFA.
const USER_SELECT = {
  id: true,
  email: true,
  username: true,
  displayName: true,
  jobTitle: true,
  status: true,
  mfaEnabled: true,
  lastLoginAt: true,
  createdAt: true,
  role: { select: { code: true, label: true, rank: true } },
  grants: { select: { permissionCode: true, expiresAt: true } },
} as const;

// Service des comptes.
@Injectable()
export class UsersService {
  // NestJS nous fournit ces services.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
  ) {}

  // Liste paginée.
  async list(query: UserQuery) {
    // Les filtres de la recherche.
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      // Statut.
      ...(query.status ? { status: query.status } : {}),
      // Rôle.
      ...(query.role ? { role: { code: query.role } } : {}),
      // Recherche textuelle.
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { username: { contains: query.q, mode: 'insensitive' } },
              { displayName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    // On lit la page et le total en même temps.
    const [items, total] = await Promise.all([
      this.prisma.client.user.findMany({
        where,
        select: USER_SELECT,
        // Par nom, par date de création ou par dernière connexion.
        orderBy:
          query.sort === 'recent'
            ? [{ createdAt: 'desc' }]
            : query.sort === 'connexion'
              ? [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }]
              : [{ displayName: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.client.user.count({ where }),
    ]);
    // On renvoie la page.
    return toPage(items, total, query);
  }

  // Détail d'un compte.
  async get(id: string) {
    // Recherche en base.
    const user = await this.prisma.client.user.findFirst({
      where: { id, deletedAt: null },
      select: USER_SELECT,
    });
    // Rien trouvé.
    if (!user) throw notFound('Compte introuvable');
    // Compte.
    return user;
  }

  // Charge un compte que l'acteur a le droit d'administrer.
  private async manageable(actor: AuthenticatedActor, id: string) {
    // On cherche en base.
    const user = await this.get(id);
    // Hiérarchie stricte (exclut aussi sa propre modification).
    if (!canManageRank(actor, user.role.rank))
      throw forbidden('Ce compte est de rang égal ou supérieur au vôtre', 'RANG_INSUFFISANT');
    // On charge un compte qu’on a le droit de gérer.
    return user;
  }

  // Charge un rôle que l'acteur a le droit d'attribuer.
  private async assignableRole(actor: AuthenticatedActor, code: string) {
    // On cherche en base.
    const role = await this.prisma.client.role.findUniqueOrThrow({
      where: { code },
      include: { permissions: true },
    });
    // Le Super-Admin ne s'attribue que par transfert.
    if (!role.assignable) throw forbidden('Ce rôle n’est pas attribuable', 'ROLE_RESERVE');
    // Rang strictement inférieur.
    if (!canManageRank(actor, role.rank))
      throw forbidden('Ce rôle est de rang égal ou supérieur au vôtre', 'RANG_INSUFFISANT');
    // Le rôle ne doit pas contenir de permission que l'acteur ne détient pas.
    this.assertGrantable(
      actor,
      role.permissions.map((item) => item.permissionCode as PermissionCode),
    );
    // Rôle attribuable.
    return role;
  }

  // Interdit de donner plus de droits que l'on n'en possède.
  private assertGrantable(actor: AuthenticatedActor, permissions: PermissionCode[]): void {
    // Permissions manquantes.
    const missing = forbiddenGrants(actor, permissions);
    // Refus détaillé.
    if (missing.length > 0)
      throw forbidden(`Permissions non détenues : ${missing.join(', ')}`, 'ELEVATION_INTERDITE');
  }

  // Crée un compte et envoie une invitation : aucun mot de passe ne circule.
  async create(actor: AuthenticatedActor, input: CreateUserInput) {
    // Rôle attribuable.
    const role = await this.assignableRole(actor, input.role);
    // Création.
    const user = await this.prisma.transaction(async (tx) => {
      // Compte sans mot de passe.
      const created = await tx.user.create({
        data: {
          email: input.email,
          username: input.username,
          displayName: input.displayName,
          jobTitle: input.jobTitle ?? null,
          roleId: role.id,
        },
        select: USER_SELECT,
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'compte.creer',
          entityType: 'User',
          entityId: created.id,
          details: { role: input.role },
        },
        tx,
      );
      // Compte créé.
      return created;
    });
    // Invitation.
    await this.sendInvitation(user);
    // Compte.
    return user;
  }

  // Renvoie une invitation expirée.
  async reinvite(actor: AuthenticatedActor, id: string): Promise<void> {
    // On charge un compte qu’on a le droit de gérer.
    const user = await this.manageable(actor, id);
    // Seulement avant activation.
    if (user.status !== 'INVITE') throw conflict('Ce compte est déjà activé');
    // Envoi.
    await this.sendInvitation(user);
  }

  // Envoie le lien d'activation.
  private async sendInvitation(user: {
    id: string;
    email: string;
    displayName: string;
  }): Promise<void> {
    // Jeton valable 72 heures.
    const token = await this.auth.issuePasswordToken(user.id, INVITE_TTL_MS);
    // Courriel : le jeton est placé après « # » pour ne pas apparaître dans les journaux web.
    await this.mail.send({
      to: user.email,
      subject: 'ORTM — Activez votre compte',
      text: `Bonjour ${user.displayName},\n\nUn compte ORTM a été créé pour vous. Choisissez votre mot de passe (lien valable 72 heures) :\n${this.env.PUBLIC_WEB_URL}/activation#token=${token}`,
    });
  }

  // Modifie un compte.
  async update(actor: AuthenticatedActor, id: string, input: UpdateUserInput) {
    // On charge un compte qu’on a le droit de gérer.
    const user = await this.manageable(actor, id);
    // Nouveau rôle éventuel.
    const role = input.role ? await this.assignableRole(actor, input.role) : null;
    // Un compte invité s'active par son lien, pas par un formulaire.
    if (input.status === 'ACTIF' && user.status === 'INVITE')
      throw badRequest('Un compte invité s’active par son lien', 'COMPTE_INVITE');
    // Écriture en base.
    return this.prisma.transaction(async (tx) => {
      // On met à jour les seuls champs fournis.
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(input.email === undefined ? {} : { email: input.email }),
          ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
          ...(input.jobTitle === undefined ? {} : { jobTitle: input.jobTitle }),
          ...(input.status === undefined ? {} : { status: input.status }),
          ...(role ? { roleId: role.id } : {}),
        },
        select: USER_SELECT,
      });
      // Changement d'adresse : les liens envoyés à l'ancienne sont annulés.
      if (input.email !== undefined && input.email !== user.email)
        await tx.passwordToken.deleteMany({ where: { userId: id, usedAt: null } });
      // Suspension : toutes les sessions sont fermées.
      if (input.status === 'SUSPENDU')
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date(), revokeReason: 'COMPTE_SUSPENDU' },
        });
      // Trace : champs modifiés, rôle et statut.
      await this.audit.record(
        {
          action: 'compte.modifier',
          entityType: 'User',
          entityId: id,
          details: {
            champs: Object.keys(input),
            ...(input.role ? { role: input.role } : {}),
            ...(input.status ? { statut: input.status } : {}),
          },
        },
        tx,
      );
      // Compte modifié.
      return updated;
    });
  }

  // Remplace les permissions individuelles.
  async setPermissions(actor: AuthenticatedActor, id: string, input: UserPermissionsInput) {
    // On charge un compte qu’on a le droit de gérer.
    const user = await this.manageable(actor, id);
    // Permissions actuelles.
    const before = new Set(user.grants.map((grant) => grant.permissionCode as PermissionCode));
    // Permissions demandées.
    const after = new Set(input.grants.map((grant) => grant.permission));
    // Ajouter ET retirer exigent de détenir la permission concernée.
    this.assertGrantable(actor, [...before.symmetricDifference(after)]);
    // Écriture en base.
    await this.prisma.transaction(async (tx) => {
      // Retire l'ancienne liste.
      await tx.userPermission.deleteMany({ where: { userId: id } });
      // Écrit la nouvelle, sans doublon.
      await tx.userPermission.createMany({
        data: [...new Map(input.grants.map((grant) => [grant.permission, grant])).values()].map(
          (grant) => ({
            userId: id,
            permissionCode: grant.permission,
            expiresAt: grant.expiresAt ? new Date(grant.expiresAt) : null,
            grantedById: actor.id,
          }),
        ),
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'compte.permissions',
          entityType: 'User',
          entityId: id,
          details: { avant: [...before], apres: [...after] },
        },
        tx,
      );
    });
    // Compte à jour.
    return this.get(id);
  }

  // Suppression logique : l'historique et les signatures sont conservés.
  async remove(actor: AuthenticatedActor, id: string): Promise<void> {
    // On charge un compte qu’on a le droit de gérer.
    await this.manageable(actor, id);
    // Écriture en base.
    await this.prisma.transaction(async (tx) => {
      // Retire l'accès.
      await tx.user.update({
        where: { id },
        data: { deletedAt: new Date(), status: 'SUSPENDU' },
      });
      // Ferme les sessions.
      await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'COMPTE_SUPPRIME' },
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record({ action: 'compte.supprimer', entityType: 'User', entityId: id }, tx);
    });
  }

  // Liste des rôles et de leurs permissions.
  async roles() {
    // Du plus élevé au plus faible.
    const roles = await this.prisma.client.role.findMany({
      orderBy: { rank: 'desc' },
      include: { permissions: { select: { permissionCode: true } } },
    });
    // Forme simplifiée.
    return roles.map(({ permissions, ...role }) => ({
      ...role,
      permissions: permissions.map((item) => item.permissionCode).sort(),
    }));
  }

  // Remplace les permissions d'un rôle.
  async setRolePermissions(actor: AuthenticatedActor, code: string, permissions: PermissionCode[]) {
    // Rôle visé.
    const role = await this.prisma.client.role.findUnique({
      where: { code },
      include: { permissions: true },
    });
    // S’il n’existe pas, on s’arrête là.
    if (!role) throw notFound('Rôle introuvable');
    // Le rôle Super-Admin n'est pas modifiable, ni un rôle de rang supérieur ou égal.
    if (!canManageRank(actor, role.rank))
      throw forbidden('Ce rôle n’est pas modifiable', 'ROLE_RESERVE');
    // La gestion des rôles reste l'exclusivité du Super-Admin.
    if (permissions.includes('role:manage'))
      throw forbidden('role:manage est réservé au Super-Admin', 'ELEVATION_INTERDITE');
    // Pas plus de droits que l'on n'en possède.
    this.assertGrantable(actor, permissions);
    // Écriture en base.
    await this.prisma.transaction(async (tx) => {
      // Retire l'ancienne liste.
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      // Écrit la nouvelle.
      await tx.rolePermission.createMany({
        data: [...new Set(permissions)].map((permissionCode) => ({
          roleId: role.id,
          permissionCode,
        })),
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'role.permissions',
          entityType: 'Role',
          entityId: role.id,
          details: {
            role: code,
            avant: role.permissions.map((item) => item.permissionCode),
            apres: permissions,
          },
        },
        tx,
      );
    });
    // Rôles à jour.
    return this.roles();
  }

  // Transfère le rôle unique de Super-Admin.
  async transferSuperAdmin(
    actor: AuthenticatedActor,
    input: { targetUserId: string; password: string; otp: string },
  ): Promise<void> {
    // Seul le titulaire peut transférer.
    if (actor.role !== 'SUPER_ADMIN') throw forbidden('Réservé au Super-Admin', 'ROLE_RESERVE');
    // Nouvelle preuve d'identité.
    await this.mfa.assertReauth(actor, input.password, input.otp);
    // Destinataire.
    const target = await this.get(input.targetUserId);
    // Conditions du transfert.
    if (target.id === actor.id) throw badRequest('Vous êtes déjà Super-Admin');
    // Compte actif protégé par une double authentification.
    if (target.status !== 'ACTIF' || !target.mfaEnabled)
      throw conflict(
        'Le destinataire doit être actif et protégé par une double authentification',
        'DESTINATAIRE_NON_CONFORME',
      );
    // Permutation atomique.
    await this.prisma.transaction(async (tx) => {
      // Rôles concernés.
      const roles = await tx.role.findMany({
        where: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } },
      });
      // Identifiant d'un rôle.
      const roleId = (code: string) => {
        // Recherche en base.
        const role = roles.find((item) => item.code === code);
        // Base mal initialisée.
        if (!role) throw new Error(`Rôle ${code} absent`);
        // Identifiant.
        return role.id;
      };
      // L'ancien titulaire libère d'abord la place unique.
      await tx.user.update({
        where: { id: actor.id },
        data: { superAdminSlot: null, roleId: roleId('ADMIN') },
      });
      // Le nouveau titulaire l'occupe.
      await tx.user.update({
        where: { id: target.id },
        data: { superAdminSlot: true, roleId: roleId('SUPER_ADMIN') },
      });
      // Les deux comptes doivent se reconnecter.
      await tx.session.updateMany({
        where: { userId: { in: [actor.id, target.id] }, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'TRANSFERT_SUPER_ADMIN' },
      });
      // On note l’action dans l’audit.
      await this.audit.record(
        { action: 'superadmin.transferer', entityType: 'User', entityId: target.id },
        tx,
      );
    });
  }
}
