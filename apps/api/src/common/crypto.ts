// Primitives cryptographiques, toutes fournies par Node.js (aucun algorithme « maison »).

// Fonctions natives.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

// Dérive une clé propre à un usage à partir de la clé principale (HKDF-SHA256). Une clé par
// usage : une signature d'URL ne peut pas servir de lien de désinscription, et inversement.
export function deriveKey(keyBase64: string, purpose: string): Buffer {
  // 32 octets dérivés, sans sel (la clé principale est déjà aléatoire).
  return Buffer.from(hkdfSync('sha256', Buffer.from(keyBase64, 'base64'), '', purpose, 32));
}

// Signature HMAC-SHA256 d'un texte, en base64url (utilisable dans une URL).
export function sign(key: Buffer, value: string): string {
  // On calcule la signature.
  return createHmac('sha256', key).update(value).digest('base64url');
}

// Compare deux signatures en temps constant : la durée ne révèle rien de la bonne valeur.
export function sameSignature(a: string, b: string): boolean {
  // Octets des deux textes.
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  // Longueurs différentes : faux tout de suite (la longueur n'est pas secrète).
  return left.length === right.length && timingSafeEqual(left, right);
}

// Empreinte SHA-256 hexadécimale : suffisante pour un jeton aléatoire de forte entropie.
export function sha256(value: string | Buffer): string {
  // On calcule l'empreinte.
  return createHash('sha256').update(value).digest('hex');
}

// Jeton aléatoire utilisable dans une URL (256 bits par défaut).
export function randomToken(bytes = 32): string {
  // Encodage base64url.
  return randomBytes(bytes).toString('base64url');
}

// Suffixe court d'identifiant d'URL (lettres minuscules et chiffres uniquement).
export function randomSuffix(): string {
  // Six caractères hexadécimaux : 16 millions de combinaisons par titre.
  return randomBytes(3).toString('hex');
}

// Chiffre un secret avec AES-256-GCM (confidentialité et intégrité).
export function encrypt(plain: string, keyBase64: string): string {
  // Vecteur d'initialisation unique de 96 bits.
  const iv = randomBytes(12);
  // Initialise le chiffrement.
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyBase64, 'base64'), iv);
  // Produit le texte chiffré.
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  // Assemble version, vecteur, sceau et données.
  return ['v1', iv, cipher.getAuthTag(), data]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join('.');
}

// Déchiffre un secret ; lève une erreur si les données ont été altérées.
export function decrypt(payload: string, keyBase64: string): string {
  // Découpe les quatre parties.
  const [version, iv, tag, data] = payload.split('.');
  // On contrôle le format.
  if (version !== 'v1' || !iv || !tag || data === undefined)
    throw new Error('Format chiffré inconnu');
  // Initialise le déchiffrement.
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(keyBase64, 'base64'),
    Buffer.from(iv, 'base64url'),
    // Longueur du sceau imposée : un sceau tronqué est refusé.
    { authTagLength: 16 },
  );
  // Fournit le sceau d'intégrité.
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  // Restitue le texte clair.
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
