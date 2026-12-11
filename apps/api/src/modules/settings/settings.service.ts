// Paramètres globaux du site.

// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Type des paramètres.
import type { SettingsUpdate } from '@ortm/domain';
// Erreur.
import { badRequest } from '../../common/errors.js';
// Configuration.
import { ENV, type Env } from '../../config/env.js';
// Services techniques.
import { AuditService } from '../../infra/audit.service.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RevalidationService } from '../../infra/revalidation.service.js';

// Clés visibles publiquement ; toute nouvelle clé est privée par défaut.
const PUBLIC_KEYS = [
  'site.name',
  'site.logoMediaId',
  'site.communiquePhotoMediaId',
  'contact.address',
  'contact.phone',
  'contact.email',
  'social.facebook',
  'social.x',
  'social.youtube',
];

// Service des paramètres.
@Injectable()
export class SettingsService {
  // NestJS nous fournit ces services.
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
  ) {}

  // Tous les paramètres.
  async all(): Promise<Record<string, unknown>> {
    // On lit.
    const rows = await this.prisma.client.setting.findMany({ orderBy: { key: 'asc' } });
    // Désencapsule les valeurs.
    return Object.fromEntries(
      rows.map((row) => [row.key, (row.value as { value: unknown }).value]),
    );
  }

  // Paramètres publics, avec les adresses complètes des images.
  async publicSettings() {
    // On lit.
    const all = await this.all();
    // Filtre les clés publiques.
    const visible = Object.fromEntries(
      Object.entries(all).filter(([key]) => PUBLIC_KEYS.includes(key)),
    );
    // Adresse d'une image.
    const url = (id: unknown) =>
      typeof id === 'string' ? `${this.env.PUBLIC_API_URL}/api/v1/media/${id}/content` : null;
    // On retourne ce qu’on a obtenu.
    return {
      ...visible,
      'site.logoUrl': url(all['site.logoMediaId']),
      'site.communiquePhotoUrl': url(all['site.communiquePhotoMediaId']),
      // L'année du copyright est calculée, jamais saisie.
      'site.copyrightYear': new Date().getUTCFullYear(),
    };
  }

  // Principe des quatre yeux (actif par défaut).
  async fourEyes(): Promise<boolean> {
    // Lecture ciblée.
    const row = await this.prisma.client.setting.findUnique({
      where: { key: 'editorial.fourEyes' },
    });
    // Seule la valeur « false » explicite désactive la règle.
    return (row?.value as { value?: unknown } | undefined)?.value !== false;
  }

  // Modifie des paramètres.
  async update(input: SettingsUpdate) {
    // Images référencées.
    const mediaIds = [input['site.logoMediaId'], input['site.communiquePhotoMediaId']].filter(
      (id): id is string => typeof id === 'string',
    );
    // Elles doivent exister, être publiques et être des images.
    if (mediaIds.length > 0) {
      // On vérifie.
      const count = await this.prisma.client.mediaAsset.count({
        where: {
          id: { in: mediaIds },
          kind: 'IMAGE',
          visibility: 'PUBLIC',
          deletedAt: null,
        },
      });
      // Image absente ou inadaptée.
      if (count !== new Set(mediaIds).size)
        throw badRequest('Image introuvable ou non publique', 'MEDIA_INVALIDE');
    }
    // Une transaction : tout passe ou rien ne passe.
    await this.prisma.transaction(async (tx) => {
      // Chaque clé fournie.
      for (const [key, value] of Object.entries(input))
        await tx.setting.upsert({
          where: { key },
          create: { key, value: { value: value ?? null } },
          update: { value: { value: value ?? null } },
        });
      // On garde une trace dans le journal d’audit.
      await this.audit.record(
        {
          action: 'parametres.modifier',
          entityType: 'Setting',
          details: { cles: Object.keys(input) },
        },
        tx,
      );
    });
    // L'en-tête et le pied de page du site (logo, coordonnées, réseaux) changent.
    this.revalidation.notify(['reglages']);
    // Paramètres à jour.
    return this.all();
  }
}
