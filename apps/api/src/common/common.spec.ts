// Tests unitaires des briques communes : configuration, chiffrement, HTML et limites GraphQL.

// Outils GraphQL.
import { buildSchema, parse, validate } from 'graphql';
// Éléments testés.
import { loadEnv } from '../config/env.js';
import { limitsRule, MAX_DEPTH } from '../graphql/protection.js';
import { decrypt, encrypt, randomSuffix } from './crypto.js';
import { cleanHtml, cleanText } from './html.js';
import { toProblem } from './problem.filter.js';

// Configuration minimale valable.
const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5433/db',
  JWT_SECRET: 'x'.repeat(40),
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};
// Configuration de production valable.
const PRODUCTION = {
  ...BASE,
  NODE_ENV: 'production',
  WEB_ORIGINS: 'https://ortm.example',
  BFF_SHARED_SECRET: 'b'.repeat(40),
  STORAGE_DRIVER: 's3',
  S3_BUCKET: 'medias',
  S3_REGION: 'auto',
  MAIL_DRIVER: 'smtp',
  SMTP_HOST: 'smtp.example',
  LIVE_PROVIDER: 'youtube',
  YOUTUBE_CLIENT_ID: 'a',
  YOUTUBE_CLIENT_SECRET: 'b',
  YOUTUBE_REFRESH_TOKEN: 'c',
  ANTIVIRUS_DRIVER: 'clamav',
};

// Configuration de l’application.
describe('configuration', () => {
  // Valeurs par défaut.
  it('accepte une configuration minimale de développement', () => {
    // Port réservé à l'API.
    expect(loadEnv(BASE).PORT).toBe(3333);
  });

  // Production.
  it('accepte une production complète et refuse chaque réglage dangereux', () => {
    // Référence.
    expect(loadEnv(PRODUCTION).NODE_ENV).toBe('production');
    // Réglages interdits.
    const dangerous: Record<string, string>[] = [
      { LIVE_PROVIDER: 'fake' },
      { MAIL_DRIVER: 'log' },
      { STORAGE_DRIVER: 'local' },
      // Documents publiés sans analyse antivirus.
      { ANTIVIRUS_DRIVER: 'off' },
      { MFA_REQUIRED: 'false' },
      { RATE_LIMIT_ENABLED: 'false' },
      { WEB_ORIGINS: 'http://ortm.example' },
      { WEB_ORIGINS: 'https://*.example' },
      { JWT_SECRET: 'court' },
      { ENCRYPTION_KEY: 'abcd' },
      // Secret partagé avec les serveurs Next.js absent ou trop court.
      { BFF_SHARED_SECRET: '' },
      { BFF_SHARED_SECRET: 'b'.repeat(31) },
      // Swagger et GraphiQL restent fermés en production.
      { SWAGGER_ENABLED: 'true' },
      { GRAPHQL_INTROSPECTION: 'true' },
    ];
    // Chaque réglage.
    for (const change of dangerous)
      expect(() => loadEnv({ ...PRODUCTION, ...change })).toThrow('Configuration invalide');
  });

  // Démonstration en ligne.
  it('en staging, accepte les services simulés mais garde la sécurité', () => {
    // Serveur de démonstration sans S3, SMTP ni YouTube.
    const staging = {
      ...BASE,
      NODE_ENV: 'production',
      APP_ENV: 'staging',
      WEB_ORIGINS: 'https://ortm-demo.example',
      BFF_SHARED_SECRET: 'b'.repeat(32),
    };
    // Accepté tel quel.
    expect(loadEnv(staging).APP_ENV).toBe('staging');
    // La double authentification et HTTPS restent obligatoires.
    expect(() => loadEnv({ ...staging, MFA_REQUIRED: 'false' })).toThrow('Configuration invalide');
    expect(() => loadEnv({ ...staging, WEB_ORIGINS: 'http://x.example' })).toThrow(
      'Configuration invalide',
    );
    // Le secret partagé avec les serveurs Next.js aussi.
    expect(() => loadEnv({ ...staging, BFF_SHARED_SECRET: '' })).toThrow('BFF_SHARED_SECRET');
    // Documentation ouverte en ligne : un mot de passe est obligatoire.
    const docs = { ...staging, SWAGGER_ENABLED: 'true', GRAPHQL_INTROSPECTION: 'true' };
    expect(() => loadEnv(docs)).toThrow('Configuration invalide');
    expect(() => loadEnv({ ...docs, DOCS_USER: 'recette', DOCS_PASSWORD: 'court' })).toThrow(
      'Configuration invalide',
    );
    expect(
      loadEnv({ ...docs, DOCS_USER: 'recette', DOCS_PASSWORD: 'une-phrase-assez-longue' })
        .DOCS_USER,
    ).toBe('recette');
  });

  // Aucune fuite.
  it('ne reproduit pas la valeur d’un secret invalide dans le message', () => {
    // Secret trop court.
    expect(() => loadEnv({ ...BASE, JWT_SECRET: 'valeur-secrete' })).not.toThrow('valeur-secrete');
  });
});

// Chiffrement.
describe('chiffrement', () => {
  // Aller-retour.
  it('restitue le texte et produit un résultat différent à chaque fois', () => {
    // Deux chiffrements du même texte.
    const [a, b] = [encrypt('secret', BASE.ENCRYPTION_KEY), encrypt('secret', BASE.ENCRYPTION_KEY)];
    // Vecteurs d'initialisation différents.
    expect(a).not.toBe(b);
    // Restitution.
    expect(decrypt(a, BASE.ENCRYPTION_KEY)).toBe('secret');
  });

  // Altération.
  it('détecte une altération ou une mauvaise clé', () => {
    // Texte chiffré.
    const payload = encrypt('secret', BASE.ENCRYPTION_KEY);
    // Octet modifié.
    const altered = payload.slice(0, -1) + (payload.endsWith('A') ? 'B' : 'A');
    expect(() => decrypt(altered, BASE.ENCRYPTION_KEY)).toThrow();
    // Autre clé.
    expect(() => decrypt(payload, Buffer.alloc(32, 2).toString('base64'))).toThrow();
  });

  // Suffixe.
  it('produit un suffixe utilisable dans une URL', () => {
    // Format.
    expect(randomSuffix()).toMatch(/^[a-f0-9]{6}$/);
  });
});

// HTML.
describe('assainissement', () => {
  // Scripts.
  it('retire tout contenu exécutable', () => {
    // Attaques classiques.
    const attacks = [
      '<script>x</script>',
      '<img src=x onerror=alert(1)>',
      '<a href="JaVaScRiPt:alert(1)">x</a>',
      '<svg onload=alert(1)>',
      '<iframe src="//evil.example"></iframe>',
      '<p style="background:url(javascript:x)">x</p>',
    ];
    // Chaque attaque.
    for (const attack of attacks)
      expect(cleanHtml(attack)).not.toMatch(/script|onerror|onload|evil|style/i);
  });

  // Contenu légitime.
  it('conserve la mise en forme éditoriale et les vidéos YouTube', () => {
    // Texte.
    expect(cleanHtml('<h2>Titre</h2><p><strong>Gras</strong></p>')).toBe(
      '<h2>Titre</h2><p><strong>Gras</strong></p>',
    );
    // Vidéo.
    expect(
      cleanHtml('<iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe>'),
    ).toContain('youtube-nocookie.com/embed/abc');
  });

  // Texte simple.
  it('conserve les caractères usuels dans un texte simple', () => {
    // Esperluette et chevrons isolés.
    expect(cleanText('Culture & « société » <b>!</b>')).toBe('Culture & « société » !');
  });
});

// Limites GraphQL.
describe('limites GraphQL', () => {
  // Schéma récursif.
  const schema = buildSchema('type Query { a: Query b: Int }');
  // Nombre d'erreurs.
  const errors = (query: string) => validate(schema, parse(query), [limitsRule]).length;
  // Imbrication.
  const nested = (depth: number) => '{ a '.repeat(depth - 1) + '{ b' + ' }'.repeat(depth);

  // Profondeur.
  it('borne la profondeur', () => {
    // Limite atteinte.
    expect(errors(nested(MAX_DEPTH))).toBe(0);
    // Limite dépassée.
    expect(errors(nested(MAX_DEPTH + 1))).toBe(1);
  });

  // Alias.
  it('borne le nombre de champs racine, même par alias ou fragment', () => {
    // Onze alias.
    const aliases = Array.from({ length: 11 }, (_, i) => `x${i}: b`).join(' ');
    expect(errors(`{ ${aliases} }`)).toBe(1);
    // Dans un fragment.
    expect(errors(`{ ...F } fragment F on Query { ${aliases} }`)).toBe(1);
  });

  // Explosion de fragments.
  it('résiste aux fragments cycliques et exponentiels', () => {
    // Cycle.
    expect(errors('{ ...F } fragment F on Query { b ...F }')).toBe(0);
    // Chaque fragment appelle deux fois le suivant : 2^20 champs.
    const bomb = Array.from(
      { length: 20 },
      (_, i) => `fragment F${i} on Query { x: a { ...F${i + 1} } y: a { ...F${i + 1} } }`,
    ).join(' ');
    // Réponse rapide et refus.
    const start = performance.now();
    expect(errors(`{ ...F0 } ${bomb} fragment F20 on Query { b }`)).toBe(1);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

// Les erreurs qu’on peut renvoyer.
describe('erreurs', () => {
  // Erreur imprévue.
  it('masque le détail d’une erreur interne', () => {
    // Message sensible.
    const problem = toProblem(new Error('mot de passe de la base : 1234'));
    // Message neutre.
    expect(problem).toMatchObject({ status: 500, code: 'ERREUR_INTERNE' });
    expect(problem.detail).not.toContain('1234');
  });
});
