// Module GraphQL : moteur Yoga (libre, GraphiQL intégré) piloté par NestJS.

// Pilote Yoga pour NestJS.
import { YogaDriver, type YogaDriverConfig } from '@graphql-yoga/nestjs';
// Outils NestJS.
import { Module, type DynamicModule } from '@nestjs/common';
// Intégration GraphQL.
import { GraphQLModule } from '@nestjs/graphql';
// Types Express.
import type { Request, Response } from 'express';
// Configuration.
import type { Env } from '../config/env.js';
// Modules métier.
import { ArticlesModule } from '../modules/articles/articles.module.js';
import { BroadcastModule } from '../modules/broadcast/broadcast.module.js';
import { CatalogModule } from '../modules/catalog/catalog.module.js';
import { InstitutionModule } from '../modules/institution/institution.module.js';
import { LivesModule } from '../modules/lives/lives.module.js';
import { SettingsModule } from '../modules/settings/settings.module.js';
import { SiteModule } from '../modules/site/site.module.js';
// Protections.
import { protectionPlugin } from './protection.js';
// Résolveurs.
import { EditorialResolver, PublicResolver } from './resolvers.js';
// Requêtes du site public (accueil, émissions, documents...).
import { SiteResolver } from './site.graphql.js';

// Module GraphQL de l'application.
@Module({})
export class OrtmGraphqlModule {
  // Construit le module selon la configuration.
  static forRoot(env: Env): DynamicModule {
    // Définition dynamique.
    return {
      module: OrtmGraphqlModule,
      imports: [
        // Services réutilisés.
        ArticlesModule,
        BroadcastModule,
        CatalogModule,
        InstitutionModule,
        LivesModule,
        SettingsModule,
        SiteModule,
        // Moteur.
        GraphQLModule.forRoot<YogaDriverConfig>({
          driver: YogaDriver,
          // Point d'accès unique.
          path: '/graphql',
          // Schéma construit en mémoire à partir des décorateurs.
          autoSchemaFile: true,
          // Ordre stable du schéma.
          sortSchema: true,
          // Explorateur interactif hors production.
          graphiql: env.GRAPHQL_INTROSPECTION,
          // Les erreurs imprévues ne sont jamais détaillées.
          maskedErrors: true,
          // CORS est déjà géré par l'application.
          cors: false,
          // Plusieurs opérations par requête : refusé.
          batching: false,
          // Protections.
          plugins: [protectionPlugin(env.GRAPHQL_INTROSPECTION)],
          // Contexte transmis aux gardes.
          context: ({ req, res }: { req: Request; res: Response }) => ({ req, res }),
        }),
      ],
      // Résolveurs.
      providers: [PublicResolver, EditorialResolver, SiteResolver],
    };
  }
}
