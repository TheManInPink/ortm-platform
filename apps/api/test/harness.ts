// Outils communs aux tests de bout en bout.

// Métadonnées d'injection.
import 'reflect-metadata';
// Hachage des mots de passe de test.
import { hash } from '@node-rs/argon2';
// Application Express.
import type { NestExpressApplication } from '@nestjs/platform-express';
// Module de test.
import { Test } from '@nestjs/testing';
// Codes du domaine.
import type { PermissionCode, RoleCode } from '@ortm/domain';
// Client HTTP de test.
import request from 'supertest';
// Application testée.
import { AppModule } from '../src/app/app.module.js';
import { configureApp } from '../src/app/configure-app.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { MailService } from '../src/infra/mail.service.js';
import { PrismaService } from '../src/infra/prisma.service.js';
import { QueueService } from '../src/infra/queue.service.js';
import { FakeLiveProvider, LIVE_PROVIDER } from '../src/modules/lives/live-provider.js';
// Base de test.
import { testDatabaseUrl } from './global-setup.js';

// Mot de passe commun des comptes de test.
export const PASSWORD = 'Une phrase de passe solide 42';
// Empreinte calculée une seule fois, avec des paramètres rapides.
const passwordHash = hash(PASSWORD, { memoryCost: 1024, timeCost: 1, parallelism: 1 });

// Compte connecté.
export interface TestUser {
  // Identifiant.
  id: string;
  // Nom d'utilisateur.
  username: string;
  // Jeton d'accès.
  token: string;
  // Jeton de renouvellement.
  refreshToken: string;
}

// Environnement de test.
export class Harness {
  // Compteur garantissant des noms uniques.
  private counter = 0;

  // Construit l'environnement.
  private constructor(
    readonly app: NestExpressApplication,
    readonly prisma: PrismaService,
    readonly mail: MailService,
    readonly provider: FakeLiveProvider,
    readonly queue: QueueService,
  ) {}

  // Démarre l'application complète.
  static async start(overrides: Partial<Record<keyof Env, string>> = {}): Promise<Harness> {
    // Configuration de test : secrets factices, aucune sortie réseau.
    const env = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: testDatabaseUrl(),
      DATABASE_POOL_SIZE: '5',
      JWT_SECRET: 'secret-de-test-sans-aucune-valeur-reelle-0123456789',
      ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      STORAGE_LOCAL_DIR: '.local/storage-test',
      MAIL_DRIVER: 'memory',
      JOBS_ENABLED: 'false',
      // La file accepte des tâches, mais seuls les tests qui l'activent les traitent.
      QUEUE_WORKERS_ENABLED: 'false',
      QUEUE_POOL_SIZE: '2',
      RATE_LIMIT_ENABLED: 'false',
      MFA_REQUIRED: 'false',
      SWAGGER_ENABLED: 'true',
      ...overrides,
    });
    // Fournisseur simulé accessible aux tests.
    const provider = new FakeLiveProvider();
    // Module de test : seul le fournisseur est remplacé.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
      .overrideProvider(LIVE_PROVIDER)
      .useValue(provider)
      .compile();
    // Application.
    const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    // Mêmes réglages qu'en production.
    configureApp(app, env);
    // Initialisation.
    await app.init();
    // Environnement prêt.
    return new Harness(
      app,
      app.get(PrismaService),
      app.get(MailService),
      provider,
      app.get(QueueService),
    );
  }

  // Arrête l'application.
  async stop(): Promise<void> {
    // Fermeture.
    await this.app.close();
  }

  // Vide les données variables en conservant les référentiels.
  async reset(): Promise<void> {
    // Tables protégées ou jamais référencées : TRUNCATE ne déclenche pas les protections
    // ligne à ligne (audit, directs). Réservé à la base « _test ».
    await this.prisma.client.$executeRawUnsafe(
      'TRUNCATE audit_logs, live_events, idempotency_keys, newsletter_deliveries, newsletter_issues, newsletter_subscribers, redirects, communiques, institutional_documents, newscasts, episodes RESTART IDENTITY',
    );
    // Articles, puis médias, puis comptes : l'ordre respecte les clés étrangères.
    await this.prisma.client.article.deleteMany();
    await this.prisma.client.mediaAsset.deleteMany();
    await this.prisma.client.user.deleteMany();
    // Boîte d'envoi vide, et plus aucune adresse en panne simulée.
    this.mail.outbox.length = 0;
    this.mail.refused.clear();
    // File de tâches vide.
    await this.queue.clear();
  }

  // Avance les nouvelles tentatives prévues : sans cela, il faudrait attendre leur délai
  // (30 secondes et plus) avant que drain() les traite.
  async hurryRetries(): Promise<void> {
    // Toutes les tâches en attente d'un nouvel essai deviennent prêtes tout de suite.
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE pgboss.job SET start_after = now() WHERE state = 'retry'`,
    );
  }

  // Client HTTP.
  get http() {
    // Serveur en mémoire.
    return request(this.app.getHttpServer());
  }

  // Crée un compte actif et le connecte.
  async user(role: RoleCode, grants: PermissionCode[] = []): Promise<TestUser> {
    // Nom unique.
    const username = `${role.toLowerCase().replace('_', '')}${++this.counter}`;
    // Création directe en base.
    const user = await this.prisma.client.user.create({
      data: {
        username,
        email: `${username}@ortm.test`,
        displayName: `Compte ${username}`,
        passwordHash: await passwordHash,
        status: 'ACTIF',
        // Place unique du Super-Admin.
        ...(role === 'SUPER_ADMIN' ? { superAdminSlot: true } : {}),
        role: { connect: { code: role } },
        grants: { create: grants.map((permissionCode) => ({ permissionCode })) },
      },
    });
    // Connexion par l'API.
    const response = await this.login(username).expect(200);
    // Compte connecté.
    return {
      id: user.id,
      username,
      token: response.body.accessToken,
      refreshToken: response.body.refreshToken,
    };
  }

  // Tente une connexion.
  login(identifier: string, password = PASSWORD, otp?: string) {
    // Appel HTTP.
    return this.http.post('/api/v1/auth/login').send({ identifier, password, otp });
  }

  // Appel authentifié.
  as(user: TestUser) {
    // En-tête.
    const auth = `Bearer ${user.token}`;
    // Verbes utilisés par les tests.
    return {
      get: (path: string) => this.http.get(path).set('authorization', auth),
      post: (path: string) => this.http.post(path).set('authorization', auth),
      put: (path: string) => this.http.put(path).set('authorization', auth),
      patch: (path: string) => this.http.patch(path).set('authorization', auth),
      delete: (path: string) => this.http.delete(path).set('authorization', auth),
    };
  }

  // Appel GraphQL.
  graphql(query: string, variables: object = {}, user?: TestUser) {
    // Requête.
    const call = this.http.post('/graphql').send({ query, variables });
    // Authentification facultative.
    return user ? call.set('authorization', `Bearer ${user.token}`) : call;
  }

  // Extrait le dernier jeton envoyé par courriel.
  lastMailToken(): string {
    // Dernier message.
    const text = this.mail.outbox.at(-1)?.text ?? '';
    // Jeton placé après « #token= ».
    const token = /#token=([\w-]+)/.exec(text)?.[1];
    // Rien trouvé.
    if (!token) throw new Error('Aucun jeton dans le dernier courriel');
    // Valeur.
    return token;
  }

  // Identifiant d'une catégorie de référence.
  async categoryId(slug = 'culture'): Promise<string> {
    // Recherche en base.
    const category = await this.prisma.client.category.findUniqueOrThrow({ where: { slug } });
    // Identifiant.
    return category.id;
  }

  // Crée un article complet au statut brouillon.
  async draft(author: TestUser, title = 'Festival sur le Niger') {
    // Appel HTTP.
    const response = await this.as(author)
      .post('/api/v1/admin/articles')
      .send({
        title,
        excerpt: 'Un chapeau.',
        body: '<p>Le texte de l’article.</p>',
        categoryIds: [await this.categoryId()],
      })
      .expect(201);
    // Article.
    return response.body as { id: string; slug: string; version: number; status: string };
  }

  // Applique une action éditoriale.
  transition(user: TestUser, id: string, body: object) {
    // On fait l’appel.
    return this.as(user).post(`/api/v1/admin/articles/${id}/transitions`).send(body);
  }
}
