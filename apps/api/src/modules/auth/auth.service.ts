// Authentification : connexion, sessions, mots de passe.

// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Types du domaine.
import type { LoginInput, PermissionCode, RoleCode } from '@ortm/domain';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Empreintes et jetons.
import { randomToken, sha256 } from '../../common/crypto.js';
// Erreurs.
import { badRequest, conflict, notFound, unauthorized } from '../../common/errors.js';
// Contexte de requête.
import { currentContext } from '../../common/request-context.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { MailService } from '../../infra/mail.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
// Services d'authentification.
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

// Nombre d'échecs avant blocage temporaire.
const MAX_FAILURES = 5;
// Durée du blocage : 15 minutes.
const LOCK_MS = 15 * 60 * 1000;
// Tolérance de deux renouvellements simultanés : 10 secondes.
const ROTATION_GRACE_MS = 10_000;
// Validité d'un lien de réinitialisation : 1 heure.
const RESET_TTL_MS = 60 * 60 * 1000;
// Validité d'une invitation : 72 heures.
export const INVITE_TTL_MS = 72 * 60 * 60 * 1000;

// Relations nécessaires au calcul des droits.
export const ACTOR_INCLUDE = {
  role: { include: { permissions: true } },
  grants: true,
} as const;

// Jetons remis au client.
export interface TokenPair {
  // Jeton d'accès (en-tête Authorization).
  accessToken: string;
  // Jeton de renouvellement à usage unique.
  refreshToken: string;
  // Durée de vie du jeton d'accès, en secondes.
  expiresIn: number;
}

// Service d'authentification.
@Injectable()
export class AuthService {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly mfa: MfaService,
  ) {}

  // Connexion par adresse électronique ou nom d'utilisateur.
  async login(input: LoginInput): Promise<TokenPair> {
    // On cherche le compte.
    const user = await this.prisma.client.user.findFirst({
      where: {
        OR: [{ email: input.identifier }, { username: input.identifier }],
        deletedAt: null,
      },
    });
    // Le mot de passe est toujours vérifié, pour un temps de réponse constant.
    const passwordOk = await this.passwords.verify(user?.passwordHash ?? null, input.password);
    // Compte inconnu : même message que pour un mauvais mot de passe.
    if (!user) return this.refuse(null, 'COMPTE_INCONNU');
    // Compte temporairement bloqué.
    if (user.lockedUntil && user.lockedUntil > new Date())
      return this.refuse(user.id, 'COMPTE_BLOQUE');
    // Mauvais mot de passe.
    if (!passwordOk) {
      // Compte l'échec.
      await this.countFailure(user.id);
      // On refuse.
      return this.refuse(user.id, 'MOT_DE_PASSE');
    }
    // Compte non actif.
    if (user.status !== 'ACTIF') return this.refuse(user.id, 'COMPTE_INACTIF');
    // Double authentification.
    if (user.mfaEnabled) {
      // Le code n'est demandé qu'après un mot de passe correct.
      if (!input.otp) throw unauthorized('Code de vérification requis', 'MFA_REQUISE');
      // On vérifie.
      if (!(await this.mfa.verifyAny(user, input.otp))) {
        // Un code faux compte comme un échec.
        await this.countFailure(user.id);
        // Sinon, c’est refusé.
        return this.refuse(user.id, 'MFA');
      }
    }
    // Remise à zéro des échecs.
    await this.prisma.client.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    // Ouverture de session.
    const pair = await this.openSession(user.id, user.mfaEnabled);
    // Historique.
    await this.recordLogin(user.id, true, 'CONNEXION');
    // Jetons.
    return pair;
  }

  // Consigne un échec puis renvoie une erreur unique.
  private async refuse(userId: string | null, reason: string): Promise<never> {
    // Historique.
    await this.recordLogin(userId, false, reason);
    // Message identique dans tous les cas : ne révèle pas l'existence du compte.
    throw unauthorized('Identifiants invalides ou compte temporairement bloqué', 'IDENTIFIANTS');
  }

  // Incrémente les échecs et bloque le compte au besoin.
  private async countFailure(userId: string): Promise<void> {
    // Incrément atomique.
    const { failedLogins } = await this.prisma.client.user.update({
      where: { id: userId },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    // Seuil atteint.
    if (failedLogins >= MAX_FAILURES)
      await this.prisma.client.user.update({
        where: { id: userId },
        data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) },
      });
  }

  // Ajoute une ligne à l'historique de connexion.
  private async recordLogin(
    userId: string | null,
    success: boolean,
    reason: string,
  ): Promise<void> {
    // Contexte courant.
    const context = currentContext();
    // On écrit en base.
    await this.prisma.client.loginEvent.create({
      data: {
        userId,
        success,
        reason,
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
      },
    });
  }

  // Crée une session et ses jetons.
  private async openSession(userId: string, mfaVerified: boolean): Promise<TokenPair> {
    // Secret de renouvellement.
    const secret = randomToken();
    // Contexte courant.
    const context = currentContext();
    // Enregistrement : seule l'empreinte est conservée.
    const session = await this.prisma.client.session.create({
      data: {
        userId,
        refreshHash: sha256(secret),
        mfaVerified,
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
        expiresAt: new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      },
    });
    // Jetons.
    return this.pair(userId, session.id, secret);
  }

  // Assemble les jetons remis au client.
  private async pair(userId: string, sessionId: string, secret: string): Promise<TokenPair> {
    // Le jeton de renouvellement désigne sa session.
    return {
      accessToken: await this.tokens.sign(userId, sessionId),
      refreshToken: `${sessionId}.${secret}`,
      expiresIn: this.env.ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  // Renouvelle les jetons ; une réutilisation suspecte ferme la session.
  async refresh(refreshToken: string): Promise<TokenPair> {
    // Décompose le jeton.
    const [sessionId = '', secret = ''] = refreshToken.split('.');
    // Format de la session.
    if (!/^[0-9a-f-]{36}$/.test(sessionId) || !secret)
      throw unauthorized('Session invalide', 'SESSION_INVALIDE');
    // Recherche en base.
    const session = await this.prisma.client.session.findUnique({
      where: { id: sessionId },
      include: { user: { select: { status: true, deletedAt: true } } },
    });
    // Session absente, fermée, expirée ou compte inactif.
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIF' ||
      session.user.deletedAt
    )
      throw unauthorized('Session invalide', 'SESSION_INVALIDE');
    // Empreinte présentée.
    const presented = sha256(secret);
    // Jeton courant : rotation.
    if (presented === session.refreshHash) {
      // Nouveau secret.
      const next = randomToken();
      // Rotation atomique : un seul appel simultané réussit.
      const { count } = await this.prisma.client.session.updateMany({
        where: { id: sessionId, refreshHash: presented, revokedAt: null },
        data: {
          refreshHash: sha256(next),
          previousHash: presented,
          rotatedAt: new Date(),
        },
      });
      // Tout s’est bien passé.
      if (count === 1) return this.pair(session.userId, sessionId, next);
      // Un autre appel vient de renouveler : le client doit utiliser ses nouveaux jetons.
      throw conflict('Renouvellement déjà en cours', 'RENOUVELLEMENT_SIMULTANE');
    }
    // Jeton tout juste remplacé : appel simultané légitime.
    if (
      presented === session.previousHash &&
      Date.now() - session.rotatedAt.getTime() < ROTATION_GRACE_MS
    )
      throw conflict('Renouvellement déjà en cours', 'RENOUVELLEMENT_SIMULTANE');
    // Jeton ancien ou inconnu : vol probable, la session est fermée.
    await this.revokeSession(sessionId, 'REUTILISATION');
    // On garde une trace dans le journal d’audit.
    await this.audit.record({
      action: 'session.reutilisation',
      entityType: 'Session',
      entityId: sessionId,
      actorId: session.userId,
    });
    // Sinon, c’est refusé.
    throw unauthorized('Session invalide', 'SESSION_INVALIDE');
  }

  // Ferme une session.
  private async revokeSession(sessionId: string, reason: string): Promise<void> {
    // Une session déjà fermée conserve son premier motif.
    await this.prisma.client.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  // Déconnexion de la session courante.
  logout(actor: AuthenticatedActor): Promise<void> {
    // Fermeture.
    return this.revokeSession(actor.sessionId, 'DECONNEXION');
  }

  // Liste les sessions ouvertes du titulaire.
  async sessions(actor: AuthenticatedActor) {
    // Sessions utilisables.
    const sessions = await this.prisma.client.session.findMany({
      where: { userId: actor.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { rotatedAt: 'desc' },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        rotatedAt: true,
        expiresAt: true,
      },
    });
    // Signale la session courante.
    return sessions.map((session) => ({
      ...session,
      current: session.id === actor.sessionId,
    }));
  }

  // Ferme une session du titulaire (jamais celle d'un autre).
  async revokeOwnSession(actor: AuthenticatedActor, sessionId: string): Promise<void> {
    // Le filtre sur le titulaire empêche l'accès à la session d'autrui.
    const { count } = await this.prisma.client.session.updateMany({
      where: { id: sessionId, userId: actor.id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: 'FERMEE_PAR_TITULAIRE' },
    });
    // Absente ou appartenant à un autre.
    if (count === 0) throw notFound('Session introuvable');
  }

  // Historique de connexion du titulaire.
  async loginHistory(actor: AuthenticatedActor) {
    // Cinquante dernières tentatives.
    return this.prisma.client.loginEvent.findMany({
      where: { userId: actor.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        success: true,
        reason: true,
        ip: true,
        userAgent: true,
        createdAt: true,
      },
    });
  }

  // Change le mot de passe du titulaire et ferme ses autres sessions.
  async changePassword(
    actor: AuthenticatedActor,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    // Empreinte actuelle.
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { passwordHash: true },
    });
    // Preuve d'identité.
    if (!(await this.passwords.verify(user.passwordHash, currentPassword)))
      throw badRequest('Mot de passe actuel incorrect', 'MOT_DE_PASSE_ACTUEL', [
        { field: 'currentPassword', message: 'Mot de passe incorrect' },
      ]);
    // Nouveau mot de passe identique.
    if (currentPassword === newPassword)
      throw badRequest('Le nouveau mot de passe doit être différent', 'MOT_DE_PASSE_IDENTIQUE');
    // Robustesse.
    this.passwords.assertStrong(newPassword, [actor.username, actor.displayName]);
    // Empreinte.
    const passwordHash = await this.passwords.hash(newPassword);
    // Tout est écrit dans une seule transaction.
    await this.prisma.transaction(async (tx) => {
      // Nouveau mot de passe.
      await tx.user.update({
        where: { id: actor.id },
        data: { passwordHash, mustChangePassword: false },
      });
      // Ferme les autres appareils.
      await tx.session.updateMany({
        where: { userId: actor.id, id: { not: actor.sessionId }, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'MOT_DE_PASSE_CHANGE' },
      });
      // Invalide les liens de réinitialisation en attente.
      await tx.passwordToken.deleteMany({ where: { userId: actor.id, usedAt: null } });
      // Trace dans le journal d’audit.
      await this.audit.record(
        { action: 'motdepasse.changer', entityType: 'User', entityId: actor.id },
        tx,
      );
    });
  }

  // Envoie un lien de réinitialisation ; la réponse est toujours la même.
  async forgotPassword(email: string): Promise<void> {
    // Compte actif.
    const user = await this.prisma.client.user.findFirst({
      where: { email, status: 'ACTIF', deletedAt: null },
    });
    // Aucun compte : on ne révèle rien.
    if (!user) return;
    // Jeton.
    const token = await this.issuePasswordToken(user.id, RESET_TTL_MS);
    // L'envoi n'est pas attendu : le temps de réponse ne révèle rien.
    void this.mail.send({
      to: user.email,
      subject: 'ORTM — Réinitialisation de votre mot de passe',
      text: `Bonjour ${user.displayName},\n\nPour choisir un nouveau mot de passe (lien valable 1 heure) :\n${this.env.PUBLIC_WEB_URL}/reinitialisation#token=${token}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    });
  }

  // Crée un jeton de mot de passe et renvoie sa valeur en clair.
  async issuePasswordToken(userId: string, ttlMs: number): Promise<string> {
    // Valeur aléatoire.
    const token = randomToken();
    // Remplace les jetons non utilisés.
    await this.prisma.transaction(async (tx) => {
      // Un seul jeton valable à la fois.
      await tx.passwordToken.deleteMany({ where: { userId, usedAt: null } });
      // Seule l'empreinte est conservée.
      await tx.passwordToken.create({
        data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) },
      });
    });
    // Valeur à transmettre par courriel.
    return token;
  }

  // Choisit un mot de passe avec un jeton (réinitialisation ou invitation).
  async resetPassword(token: string, newPassword: string): Promise<void> {
    // Recherche par empreinte.
    const record = await this.prisma.client.passwordToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    // Erreur commune.
    const invalid = () => badRequest('Lien invalide ou expiré', 'LIEN_INVALIDE');
    // Jeton inconnu, utilisé, expiré, ou compte retiré.
    if (
      !record ||
      record.usedAt ||
      record.expiresAt <= new Date() ||
      record.user.deletedAt ||
      record.user.status === 'SUSPENDU'
    )
      throw invalid();
    // Robustesse.
    this.passwords.assertStrong(newPassword, [record.user.username, record.user.displayName]);
    // Empreinte.
    const passwordHash = await this.passwords.hash(newPassword);
    // Une transaction : tout passe ou rien ne passe.
    await this.prisma.transaction(async (tx) => {
      // Consommation unique du jeton.
      const { count } = await tx.passwordToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      // Utilisation simultanée.
      if (count === 0) throw invalid();
      // Nouveau mot de passe, compte activé et débloqué.
      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash,
          status: 'ACTIF',
          mustChangePassword: false,
          failedLogins: 0,
          lockedUntil: null,
        },
      });
      // Ferme toutes les sessions.
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'MOT_DE_PASSE_REINITIALISE' },
      });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'motdepasse.reinitialiser',
          entityType: 'User',
          entityId: record.userId,
          actorId: record.userId,
        },
        tx,
      );
    });
  }

  // Retrouve l'acteur correspondant à un jeton d'accès.
  async authenticate(accessToken: string): Promise<AuthenticatedActor | null> {
    // Vérifie la signature et l'expiration.
    const claims = await this.tokens.verify(accessToken);
    // Jeton invalide.
    if (!claims) return null;
    // Session, compte et droits en une seule requête.
    const session = await this.prisma.client.session.findUnique({
      where: { id: claims.sessionId },
      include: { user: { include: ACTOR_INCLUDE } },
    });
    // Session fermée, expirée, détournée ou compte retiré.
    if (
      !session ||
      session.userId !== claims.userId ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIF' ||
      session.user.deletedAt
    )
      return null;
    // Compte.
    const { user } = session;
    // Date de référence des permissions temporaires.
    const now = new Date();
    // Permissions effectives : rôle et attributions individuelles non expirées.
    const permissions = new Set<PermissionCode>([
      ...user.role.permissions.map((item) => item.permissionCode as PermissionCode),
      ...user.grants
        .filter((grant) => !grant.expiresAt || grant.expiresAt > now)
        .map((grant) => grant.permissionCode as PermissionCode),
    ]);
    // Acteur complet.
    return {
      id: user.id,
      role: user.role.code as RoleCode,
      rank: user.role.rank,
      permissions,
      sessionId: session.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      mfaEnabled: user.mfaEnabled,
      mfaVerified: session.mfaVerified,
      mustChangePassword: user.mustChangePassword,
    };
  }
}
