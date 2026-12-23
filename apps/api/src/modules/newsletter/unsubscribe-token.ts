// Jeton de désinscription de la lettre d'information.
// Il est calculé à partir de l'adresse et d'une clé secrète (HMAC), au lieu d'être tiré au
// hasard : chaque numéro de la lettre peut ainsi porter un lien de désinscription valable, alors
// que la base ne garde que l'empreinte du jeton, jamais le jeton lui-même.

// Clé dérivée et signature.
import { deriveKey, sign } from '../../common/crypto.js';

// Calcule le jeton d'une adresse. Le même calcul donne toujours le même jeton, tant que
// ENCRYPTION_KEY ne change pas.
export function unsubscribeToken(encryptionKey: string, email: string): string {
  // Clé propre à cet usage, puis signature de l'adresse en minuscules.
  return sign(deriveKey(encryptionKey, 'ortm:lettre-desinscription'), email.trim().toLowerCase());
}
