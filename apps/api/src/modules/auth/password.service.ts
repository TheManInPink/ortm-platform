// Hachage des mots de passe avec Argon2id (recommandation OWASP, préféré à bcrypt).

// Implémentation Rust d'Argon2, sans compilation locale.
import { hash, verify } from '@node-rs/argon2';
// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Erreur 400.
import { badRequest } from '../../common/errors.js';

// Paramètres OWASP : 19 Mio de mémoire, 2 passes, 1 fil (Argon2id est la variante par défaut).
const PARAMETERS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

// Mots de passe trop répandus pour être acceptés malgré leur longueur.
const COMMON = ['motdepasse', 'password', 'azerty', 'qwerty', '123456', 'ortm'];

// Service de hachage.
@Injectable()
export class PasswordService {
  // Empreinte factice : égalise le temps de réponse quand le compte n'existe pas.
  private readonly dummy = hash('empreinte-factice-ortm', PARAMETERS);

  // Calcule l'empreinte d'un mot de passe.
  hash(password: string): Promise<string> {
    // Le sel aléatoire est inclus dans le résultat.
    return hash(password, PARAMETERS);
  }

  // Vérifie un mot de passe ; effectue le même travail si l'empreinte est absente.
  async verify(stored: string | null, password: string): Promise<boolean> {
    // Vérification réelle ou factice.
    const valid = await verify(stored ?? (await this.dummy), password);
    // Une empreinte absente n'est jamais valide.
    return stored !== null && valid;
  }

  // Refuse un mot de passe trop prévisible.
  assertStrong(password: string, identity: string[]): void {
    // Comparaison sans casse.
    const lower = password.toLowerCase();
    // Le mot de passe, dépouillé d'un élément connu, doit rester long.
    const weak = [...COMMON, ...identity.map((item) => item.toLowerCase())]
      .filter((item) => item.length >= 4)
      .some((item) => lower.includes(item) && lower.replaceAll(item, '').length < 8);
    // Variété minimale de caractères : « aaaaaaaaaaaa » est refusé.
    if (weak || new Set(lower).size < 5)
      throw badRequest('Ce mot de passe est trop prévisible', 'MOT_DE_PASSE_FAIBLE', [
        { field: 'newPassword', message: 'Choisissez une phrase plus longue et personnelle' },
      ]);
  }
}
