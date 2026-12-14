// Référentiels administrables : catégories, régions et chaînes.

// Outil NestJS.
import { Injectable } from '@nestjs/common';
// Outils du domaine.
import {
  slugify,
  type categorySchema,
  type channelUpdateSchema,
  type regionSchema,
} from '@ortm/domain';
// Type déduit.
import type { z } from 'zod';
// Erreurs.
import { conflict, notFound } from '../../common/errors.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RevalidationService } from '../../infra/revalidation.service.js';
// Médias.
import { MediaService } from '../media/media.service.js';

// Catégorie validée.
type CategoryInput = z.output<typeof categorySchema>;
// Région validée.
type RegionInput = z.output<typeof regionSchema>;
// Chaîne validée.
type ChannelInput = z.output<typeof channelUpdateSchema>;

// Service des référentiels.
@Injectable()
export class CatalogService {
  // Services injectés par NestJS.
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly media: MediaService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Catégories visibles.
  async categories() {
    // Ordre éditorial.
    return this.prisma.client.category.findMany({
      where: { isActive: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  // Crée une catégorie.
  async createCategory(input: CategoryInput) {
    // L'identifiant d'URL découle du nom.
    const category = await this.prisma.client.category.create({
      data: { ...input, slug: slugify(input.name) },
    });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'categorie.creer',
      entityType: 'Category',
      entityId: category.id,
    });
    // Les menus et les pages de rubriques du site changent.
    this.revalidation.notify(['referentiels']);
    // On renvoie le résultat.
    return category;
  }

  // Modifie une catégorie ; l'identifiant d'URL reste stable.
  async updateCategory(id: string, input: CategoryInput) {
    // Écriture en base.
    const category = await this.prisma.client.category.update({
      where: { id },
      data: input,
    });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'categorie.modifier',
      entityType: 'Category',
      entityId: id,
    });
    // Nom ou visibilité changés : le site se met à jour.
    this.revalidation.notify(['referentiels']);
    // On retourne ce qu’on a obtenu.
    return category;
  }

  // Supprime une catégorie inutilisée.
  async removeCategory(id: string): Promise<void> {
    // Articles associés.
    const used = await this.prisma.client.articleCategory.count({
      where: { categoryId: id },
    });
    // Suppression impossible : on conseille de masquer.
    if (used > 0)
      throw conflict(`Catégorie utilisée par ${used} article(s) : masquez-la`, 'UTILISEE');
    // On supprime.
    await this.prisma.client.category.delete({ where: { id } });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'categorie.supprimer',
      entityType: 'Category',
      entityId: id,
    });
    // La rubrique disparaît du site.
    this.revalidation.notify(['referentiels']);
  }

  // Régions, district en dernier.
  async regions() {
    // Ordre d'affichage.
    return this.prisma.client.region.findMany({
      orderBy: [{ type: 'asc' }, { position: 'asc' }, { name: 'asc' }],
    });
  }

  // Crée une région.
  async createRegion(input: RegionInput) {
    // L'identifiant d'URL découle du nom.
    const region = await this.prisma.client.region.create({
      data: { ...input, slug: slugify(input.name) },
    });
    // Trace dans le journal d’audit.
    await this.audit.record({
      action: 'region.creer',
      entityType: 'Region',
      entityId: region.id,
    });
    // La liste des régions du site change.
    this.revalidation.notify(['referentiels']);
    // On renvoie le résultat.
    return region;
  }

  // Modifie une région ; l'identifiant d'URL reste stable.
  async updateRegion(id: string, input: RegionInput) {
    // Écriture en base.
    const region = await this.prisma.client.region.update({ where: { id }, data: input });
    // On note l’action dans l’audit.
    await this.audit.record({
      action: 'region.modifier',
      entityType: 'Region',
      entityId: id,
    });
    // Le site se met à jour.
    this.revalidation.notify(['referentiels']);
    // On retourne ce qu’on a obtenu.
    return region;
  }

  // Chaînes visibles.
  async channels() {
    // Lecture avec logo.
    const rows = await this.prisma.client.channel.findMany({
      where: { isActive: true },
      orderBy: { position: 'asc' },
      include: { logo: true },
    });
    // Le logo est converti en adresse publique.
    return rows.map(({ logo, logoId: _logoId, ...channel }) => ({
      ...channel,
      logo: this.media.image(logo),
    }));
  }

  // Chaîne et ses contenus permanents.
  async channel(slug: string) {
    // Recherche en base.
    const row = await this.prisma.client.channel.findFirst({
      where: { slug, isActive: true },
      include: {
        logo: true,
        // Créneaux de journaux.
        slots: { where: { isActive: true }, orderBy: { position: 'asc' } },
        // Émissions publiées.
        programs: {
          where: { status: 'PUBLIE' },
          orderBy: { position: 'asc' },
          select: { id: true, slug: true, title: true, hostName: true },
        },
      },
    });
    // Absente.
    if (!row) throw notFound('Chaîne introuvable');
    // Le logo est converti.
    const { logo, logoId: _logoId, ...channel } = row;
    // On renvoie le résultat.
    return { ...channel, logo: this.media.image(logo) };
  }

  // Modifie une chaîne (logo, flux, ordre…).
  async updateChannel(id: string, input: ChannelInput) {
    // Logo valide.
    await this.media.assertPublicImage(input.logoId);
    // Enregistrement : seules les clés fournies sont écrites.
    const channel = await this.prisma.client.channel.update({
      where: { id },
      data: Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
    });
    // Trace dans le journal d’audit.
    await this.audit.record({
      action: 'chaine.modifier',
      entityType: 'Channel',
      entityId: id,
      details: { champs: Object.keys(input) },
    });
    // Les onglets des émissions et les pages des radios (flux, logo) changent.
    this.revalidation.notify(['audiovisuel']);
    // On retourne ce qu’on a obtenu.
    return channel;
  }
}
