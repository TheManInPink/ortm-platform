// Double authentification TOTP (RFC 6238) avec codes de secours.

// Génération aléatoire.
import { randomInt } from 'node:crypto';
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Bibliothèque TOTP.
import { generateSecret, generateURI, verify } from 'otplib';
// Chiffrement et empreintes.
import { decrypt, encrypt, sha256 } from '../../common/crypto.js';
// Erreurs.
import { badRequest, conflict, unauthorized } from '../../common/errors.js';
// Acteur.
import type { AuthenticatedActor } from '../../common/actor.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
// Vérification du mot de passe.
import { PasswordService } from './password.service.js';

// Alphabet sans caractères ambigus (0/O, 1/I).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Durée d'un pas TOTP en secondes.
const STEP_SECONDS = 30;

// Champs nécessaires à la vérification.
interface MfaUser {
  // Compte.
  id: string;
  // Secret chiffré.
  mfaSecret: string | null;
}

// Service MFA.
@Injectable()
export class MfaService {
  // Services injectés par NestJS.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
  ) {}

  // Vérifie un code TOTP et consomme son pas de temps (un code ne sert qu'une fois).
  async verifyTotp(user: MfaUser, otp: string): Promise<boolean> {
    // Seuls six chiffres sont possibles.
    if (!user.mfaSecret || !/^\d{6}$/.test(otp)) return false;
    // Vérification avec une tolérance d'un pas pour les horloges décalées.
    const result = await verify({
      secret: decrypt(user.mfaSecret, this.env.ENCRYPTION_KEY),
      token: otp,
      epochTolerance: STEP_SECONDS,
    });
    // Code incorrect.
    if (!result.valid) return false;
    // Pas de temps correspondant au code accepté.
    const step = BigInt(Math.floor(Date.now() / 1000 / STEP_SECONDS) + result.delta);
    // Consommation atomique : refusée si ce pas, ou un pas ultérieur, a déjà servi.
    const { count } = await this.prisma.client.user.updateMany({
      where: {
        id: user.id,
        OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }],
      },
      data: { mfaLastStep: step },
    });
    // Vrai si le code vient d'être consommé.
    return count === 1;
  }

  // Vérifie un code TOTP ou, à défaut, un code de secours.
  async verifyAny(user: MfaUser, otp: string): Promise<boolean> {
    // Essai TOTP.
    if (await this.verifyTotp(user, otp)) return true;
    // Normalise le code de secours.
    const code = otp.toUpperCase().replace(/[^A-Z0-9]/g, '');
    // Consommation atomique du code de secours.
    const { count } = await this.prisma.client.mfaRecoveryCode.updateMany({
      where: { userId: user.id, codeHash: sha256(code), usedAt: null },
      data: { usedAt: new Date() },
    });
    // Vrai si un code vient d'être consommé.
    return count === 1;
  }

  // Étape 1 : prépare un secret, inactif tant qu'il n'est pas confirmé.
  async setup(actor: AuthenticatedActor): Promise<{ secret: string; otpauthUrl: string }> {
    // Déjà active : il faut d'abord la désactiver.
    if (actor.mfaEnabled) throw conflict('La double authentification est déjà active');
    // Nouveau secret.
    const secret = generateSecret();
    // Enregistrement chiffré.
    await this.prisma.client.user.update({
      where: { id: actor.id },
      data: {
        mfaSecret: encrypt(secret, this.env.ENCRYPTION_KEY),
        mfaLastStep: null,
      },
    });
    // Adresse à transformer en QR code par l'interface.
    return {
      secret,
      otpauthUrl: generateURI({ issuer: 'ORTM', label: actor.username, secret }),
    };
  }

  // Étape 2 : confirme le secret et remet les codes de secours (affichés une seule fois).
  async enable(actor: AuthenticatedActor, otp: string): Promise<{ recoveryCodes: string[] }> {
    // Déjà active.
    if (actor.mfaEnabled) throw conflict('La double authentification est déjà active');
    // Secret préparé.
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { id: true, mfaSecret: true },
    });
    // Confirmation.
    if (!(await this.verifyTotp(user, otp)))
      throw badRequest('Code incorrect ou expiré', 'CODE_INVALIDE');
    // Dix codes de secours de dix caractères.
    const recoveryCodes = Array.from({ length: 10 }, () =>
      Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
    );
    // Activation atomique.
    await this.prisma.transaction(async (tx) => {
      // Remplace d'éventuels anciens codes.
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: actor.id } });
      // Seules les empreintes sont conservées.
      await tx.mfaRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({ userId: actor.id, codeHash: sha256(code) })),
      });
      // Active la protection.
      await tx.user.update({ where: { id: actor.id }, data: { mfaEnabled: true } });
      // La session courante est considérée comme vérifiée.
      await tx.session.update({
        where: { id: actor.sessionId },
        data: { mfaVerified: true },
      });
      // On note l’action dans l’audit.
      await this.audit.record(
        { action: 'mfa.activer', entityType: 'User', entityId: actor.id },
        tx,
      );
    });
    // Codes présentés avec un tiret central pour la lisibilité.
    return {
      recoveryCodes: recoveryCodes.map((code) => `${code.slice(0, 5)}-${code.slice(5)}`),
    };
  }

  // Désactive la protection après une nouvelle preuve d'identité.
  async disable(actor: AuthenticatedActor, password: string, otp: string): Promise<void> {
    // Preuve exigée.
    await this.assertReauth(actor, password, otp);
    // Désactivation atomique.
    await this.prisma.transaction(async (tx) => {
      // Efface le secret.
      await tx.user.update({
        where: { id: actor.id },
        data: { mfaEnabled: false, mfaSecret: null, mfaLastStep: null },
      });
      // Efface les codes de secours.
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: actor.id } });
      // Aucune session ne reste considérée comme vérifiée.
      await tx.session.updateMany({
        where: { userId: actor.id },
        data: { mfaVerified: false },
      });
      // On note l’action dans l’audit.
      await this.audit.record(
        { action: 'mfa.desactiver', entityType: 'User', entityId: actor.id },
        tx,
      );
    });
  }

  // Exige mot de passe ET code pour une action critique.
  async assertReauth(actor: AuthenticatedActor, password: string, otp: string): Promise<void> {
    // Compte concerné.
    const user = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { id: true, passwordHash: true, mfaEnabled: true, mfaSecret: true },
    });
    // Mot de passe.
    const passwordOk = await this.passwords.verify(user.passwordHash, password);
    // Code : la protection doit être active.
    const otpOk = passwordOk && user.mfaEnabled && (await this.verifyAny(user, otp));
    // Message unique.
    if (!otpOk) throw unauthorized('Mot de passe ou code incorrect', 'REAUTHENTIFICATION');
  }
}
