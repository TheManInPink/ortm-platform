// Jetons d'accès JWT de courte durée. Ils ne contiennent ni rôle ni permission :
// les droits sont relus en base à chaque requête, une révocation est donc immédiate.

// Signature et vérification JOSE.
import { jwtVerify, SignJWT } from 'jose';
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Configuration.
import { ENV, type Env } from '../../config/env.js';

// Émetteur attendu.
const ISSUER = 'ortm-api';
// Destinataire attendu.
const AUDIENCE = 'ortm-clients';

// Service de jetons.
@Injectable()
export class TokenService {
  // Clé de signature.
  private readonly key: Uint8Array;

  // Prépare la clé.
  constructor(@Inject(ENV) private readonly env: Env) {
    // Conversion en octets.
    this.key = new TextEncoder().encode(env.JWT_SECRET);
  }

  // Émet un jeton d'accès.
  sign(userId: string, sessionId: string): Promise<string> {
    // Charge utile minimale.
    return (
      new SignJWT({ sid: sessionId })
        // Algorithme symétrique : seule l'API signe et vérifie.
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        // Titulaire.
        .setSubject(userId)
        // Émetteur et destinataire.
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        // Dates.
        .setIssuedAt()
        .setExpirationTime(`${this.env.ACCESS_TOKEN_TTL_SECONDS}s`)
        // Signature.
        .sign(this.key)
    );
  }

  // Vérifie un jeton ; renvoie null s'il est invalide ou expiré.
  async verify(token: string): Promise<{ userId: string; sessionId: string } | null> {
    try {
      // Algorithme, émetteur et destinataire sont imposés.
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      // Contrôle de la forme.
      if (typeof payload.sub !== 'string' || typeof payload['sid'] !== 'string') return null;
      // Identifiants extraits.
      return { userId: payload.sub, sessionId: payload['sid'] };
    } catch {
      // Toute erreur équivaut à un jeton invalide.
      return null;
    }
  }
}
