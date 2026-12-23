// Lecture et validation des variables d'environnement : l'API refuse de démarrer si l'une est invalide.

// Bibliothèque de validation.
import { z } from 'zod';

// Booléen écrit sous forme de texte.
const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', ''])
    .default(fallback ? 'true' : 'false')
    .transform((value) => (value === '' ? fallback : value === 'true'));
// Texte facultatif : une valeur vide équivaut à une absence.
const optional = z
  .string()
  .optional()
  .transform((value) => value || undefined);

// Schéma complet de la configuration.
const envSchema = z
  .object({
    // Environnement d'exécution.
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    // Type de déploiement. « staging » sert aux démonstrations : HTTPS et sécurité obligatoires,
    // mais directs simulés, courriels journalisés et disque local restent permis.
    APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
    // Port HTTP.
    PORT: z.coerce.number().int().min(0).max(65_535).default(3333),
    // URL publique de l'API.
    PUBLIC_API_URL: z.url().default('http://localhost:3333'),
    // URL publique du site.
    PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
    // Origines CORS, comparées à l'identique.
    WEB_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim().replace(/\/$/, ''))
          .filter(Boolean),
      )
      .pipe(z.array(z.url().refine((origin) => !origin.includes('*'), 'Le joker est interdit'))),
    // Nombre de proxys de confiance.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    // Secret partagé avec les serveurs Next.js (site et back-office). Avec lui, l'API croit
    // l'adresse du visiteur qu'ils transmettent, et elle reconnaît le serveur du site quand il
    // remplit son cache. Obligatoire en ligne (voir plus bas).
    BFF_SHARED_SECRET: optional,
    // Secret partagé avec le site public : l'API le présente quand elle demande au site de
    // rafraîchir ses pages après une publication. Sans lui, aucune demande n'est envoyée et
    // le site se met à jour tout seul, au bout de quelques minutes.
    REVALIDATE_SECRET: optional.pipe(
      z.string().min(32, 'REVALIDATE_SECRET doit compter au moins 32 caractères').optional(),
    ),
    // Adresse de la route de rafraîchissement du site, vue depuis l'API. Par défaut, celle du
    // site public (PUBLIC_WEB_URL/api/revalidate). On la change quand l'API joint le site par
    // une adresse interne, par exemple http://web:3000 dans Docker Compose.
    REVALIDATE_URL: optional.pipe(z.url().optional()),
    // Identifiants HTTP Basic qui protègent Swagger et GraphiQL quand ils sont ouverts en ligne.
    DOCS_USER: optional,
    DOCS_PASSWORD: optional,
    // Niveau de journalisation.
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    // Suivi des erreurs : adresse (DSN) du projet GlitchTip ou Sentry. Vide : rien n'est envoyé.
    SENTRY_DSN: optional.pipe(z.url().optional()),
    // Version déployée (empreinte du commit), jointe aux erreurs et aux traces. Render donne la
    // sienne dans RENDER_GIT_COMMIT (voir loadEnv).
    RELEASE: optional,
    // Traces et métriques : adresse du collecteur OpenTelemetry (OTLP sur HTTP). Vide : éteint.
    // Les autres variables standard (OTEL_EXPORTER_OTLP_HEADERS, OTEL_TRACES_SAMPLER...) sont
    // lues directement par le kit OpenTelemetry.
    OTEL_EXPORTER_OTLP_ENDPOINT: optional.pipe(z.url().optional()),
    // Tâches planifiées.
    JOBS_ENABLED: bool(true),
    // Introspection GraphQL et GraphiQL.
    GRAPHQL_INTROSPECTION: bool(false),
    // Documentation Swagger.
    SWAGGER_ENABLED: bool(false),
    // Impose la double authentification aux comptes à privilèges.
    MFA_REQUIRED: bool(true),
    // Limitation de débit (désactivable pour les tests uniquement).
    RATE_LIMIT_ENABLED: bool(true),
    // Requêtes permises par minute et par route à un visiteur.
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(240),
    // Requêtes permises par minute et par route à un front de confiance qui lit pour lui-même :
    // le serveur du site, quand il remplit son cache. Il présente BFF_SHARED_SECRET sans adresse
    // de visiteur. Sans ce plafond à part, tous les lecteurs du site se partageraient la limite
    // d'un seul visiteur, puisque l'API ne voit que l'adresse du serveur Next.js.
    RATE_LIMIT_SERVER_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(3000),
    // Base de données.
    DATABASE_URL: z.string().startsWith('postgres'),
    // Taille du groupe de connexions.
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
    // Secret JWT.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET doit compter au moins 32 caractères'),
    // Clé de chiffrement : 32 octets exactement.
    ENCRYPTION_KEY: z
      .string()
      .refine(
        (value) => Buffer.from(value, 'base64').length === 32,
        'ENCRYPTION_KEY doit représenter 32 octets en base64',
      ),
    // Durée du jeton d'accès.
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    // Durée absolue d'une session.
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
    // Stockage.
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    // Dossier du stockage local.
    STORAGE_LOCAL_DIR: z.string().default('.local/storage'),
    // Paramètres S3.
    S3_ENDPOINT: optional,
    S3_REGION: optional,
    S3_BUCKET: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    // Durée de vie d'une URL signée vers un fichier privé, en secondes (5 minutes par défaut).
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    // Antivirus des documents et des sons : « clamav » (démon clamd) ou « off » (rien n'est
    // analysé, le fichier reste « non analysé »). Obligatoire en production.
    ANTIVIRUS_DRIVER: z.enum(['off', 'clamav']).default('off'),
    // Adresse et port du démon clamd.
    CLAMAV_HOST: z.string().default('127.0.0.1'),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65_535).default(3310),
    // Temps maximal d'une analyse, en millisecondes.
    CLAMAV_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(60_000),
    // Cette instance traite les tâches de la file (pg-boss). Toutes les instances peuvent en
    // ajouter ; on peut réserver le traitement à une instance dédiée en coupant ailleurs.
    QUEUE_WORKERS_ENABLED: bool(true),
    // Connexions PostgreSQL ouvertes par pg-boss.
    QUEUE_POOL_SIZE: z.coerce.number().int().min(1).max(20).default(3),
    // Secondes entre deux lectures de la file par une instance qui traite (les tests la montent
    // à une heure, pour que seules les tâches passées à drain() soient traitées).
    QUEUE_POLL_SECONDS: z.coerce.number().min(0.5).max(3600).default(2),
    // Courriel.
    MAIL_DRIVER: z.enum(['log', 'smtp', 'memory']).default('log'),
    MAIL_FROM: z.string().default('ORTM <no-reply@ortm.local>'),
    SMTP_HOST: optional,
    SMTP_PORT: z.preprocess((value) => value || 587, z.coerce.number().int()),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,
    // Directs.
    LIVE_PROVIDER: z.enum(['fake', 'youtube']).default('fake'),
    // Visibilité des directs créés sur YouTube : « unlisted » est pratique pour les essais.
    YOUTUBE_PRIVACY: z.enum(['public', 'unlisted']).default('public'),
    YOUTUBE_CLIENT_ID: optional,
    YOUTUBE_CLIENT_SECRET: optional,
    YOUTUBE_REFRESH_TOKEN: optional,
  })
  .superRefine((env, context) => {
    // Ajoute une erreur lisible.
    const fail = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    // Le pilote S3 exige tous ses paramètres.
    if (env.STORAGE_DRIVER === 's3' && !(env.S3_BUCKET && env.S3_REGION))
      fail('S3_BUCKET', 'S3_BUCKET et S3_REGION sont requis avec STORAGE_DRIVER=s3');
    // Le pilote SMTP exige un serveur.
    if (env.MAIL_DRIVER === 'smtp' && !env.SMTP_HOST)
      fail('SMTP_HOST', 'SMTP_HOST est requis avec MAIL_DRIVER=smtp');
    // Le fournisseur YouTube exige les identifiants OAuth.
    if (
      env.LIVE_PROVIDER === 'youtube' &&
      !(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET && env.YOUTUBE_REFRESH_TOKEN)
    )
      fail('YOUTUBE_CLIENT_ID', 'Les trois variables YOUTUBE_* sont requises');
    // Type de déploiement réel : sans APP_ENV, on reprend NODE_ENV (la production reste stricte).
    const appEnv = env.APP_ENV ?? env.NODE_ENV;
    // Un serveur exposé sur Internet (staging ou production) doit être protégé.
    const deployed = appEnv === 'staging' || appEnv === 'production';
    // Garde-fous communs aux serveurs exposés.
    if (deployed) {
      // Double authentification imposée.
      if (!env.MFA_REQUIRED)
        fail('MFA_REQUIRED', 'La double authentification est obligatoire en ligne');
      // Limitation de débit imposée.
      if (!env.RATE_LIMIT_ENABLED)
        fail('RATE_LIMIT_ENABLED', 'La limitation de débit est obligatoire en ligne');
      // Origines en HTTPS.
      if (env.WEB_ORIGINS.some((origin) => !origin.startsWith('https://')))
        fail('WEB_ORIGINS', 'Les origines doivent être en HTTPS en ligne');
      // Secret partagé long. Sans lui, l'API ne voit que l'adresse des serveurs Next.js : tout
      // le site partagerait la limite de débit d'un seul visiteur, et la limite des tentatives
      // de connexion, comptée par adresse, bloquerait tout le monde en même temps.
      if ((env.BFF_SHARED_SECRET?.length ?? 0) < 32)
        fail(
          'BFF_SHARED_SECRET',
          'BFF_SHARED_SECRET (32 caractères au moins) est obligatoire en ligne',
        );
    }
    // En ligne, une documentation ouverte doit être protégée par un mot de passe solide.
    if (deployed && (env.SWAGGER_ENABLED || env.GRAPHQL_INTROSPECTION)) {
      // Il faut les deux, et un mot de passe long.
      if (!env.DOCS_USER || !env.DOCS_PASSWORD || env.DOCS_PASSWORD.length < 12)
        fail(
          'DOCS_PASSWORD',
          'DOCS_USER et DOCS_PASSWORD (12 caractères) protègent la documentation en ligne',
        );
    }
    // Garde-fous propres à la vraie production.
    if (appEnv === 'production') {
      // En production, Swagger et GraphiQL restent fermés.
      if (env.SWAGGER_ENABLED || env.GRAPHQL_INTROSPECTION)
        fail('SWAGGER_ENABLED', 'Swagger et l’introspection GraphQL sont fermés en production');
      // Pas de direct simulé en production.
      if (env.LIVE_PROVIDER === 'fake')
        fail('LIVE_PROVIDER', 'Le fournisseur simulé est interdit en production');
      // Pas de courriel seulement journalisé : il contient des jetons.
      if (env.MAIL_DRIVER !== 'smtp')
        fail('MAIL_DRIVER', 'MAIL_DRIVER=smtp est obligatoire en production');
      // Le disque des hébergeurs est éphémère.
      if (env.STORAGE_DRIVER !== 's3')
        fail('STORAGE_DRIVER', 'STORAGE_DRIVER=s3 est obligatoire en production');
      // Aucun document n'est publié sans analyse antivirus.
      if (env.ANTIVIRUS_DRIVER !== 'clamav')
        fail('ANTIVIRUS_DRIVER', 'ANTIVIRUS_DRIVER=clamav est obligatoire en production');
    }
  })
  // Sans APP_ENV, on reprend NODE_ENV : « production » reste donc strict par défaut.
  .transform((env) => ({ ...env, APP_ENV: env.APP_ENV ?? env.NODE_ENV }));

// Type de la configuration validée.
export type Env = z.output<typeof envSchema>;

// Jeton d'injection NestJS de la configuration.
export const ENV = Symbol('ENV');

// Valide un ensemble de variables et produit un message clair en cas d'erreur.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Validation sans exception.
  const result = envSchema.safeParse({
    ...source,
    // Sans version explicite, celle que donne l'hébergeur.
    RELEASE: source['RELEASE'] || source['RENDER_GIT_COMMIT'],
  });
  // Succès : configuration typée.
  if (result.success) return result.data;
  // Échec : liste des variables fautives, sans leurs valeurs.
  const details = result.error.issues
    .map((issue) => `  - ${issue.path.join('.')} : ${issue.message}`)
    .join('\n');
  // On arrête le démarrage.
  throw new Error(`Configuration invalide :\n${details}`);
}
