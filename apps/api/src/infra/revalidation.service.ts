// Rafraîchissement du site public après une publication.
// Le site (apps/web) garde ses pages en cache (rendu ISR) et ne les reconstruit que de temps en
// temps. Quand un contenu visible change, l'API appelle la route /api/revalidate du site : les
// pages concernées sont reconstruites à la visite suivante, sans attendre.

// Outils NestJS.
import { Inject, Injectable, Logger } from '@nestjs/common';
// Liste des contenus et forme de la demande, partagées avec le site.
import { siteRevalidationSchema, type SiteContent } from '@ortm/domain';
// Identifiant de corrélation de la requête en cours.
import { currentContext } from '../common/request-context.js';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Attente maximale d'une réponse du site : au-delà, on abandonne sans bloquer personne.
const TIMEOUT_MS = 5000;

// Service d'appel au site.
@Injectable()
export class RevalidationService {
  // Journal technique.
  private readonly logger = new Logger('Revalidation');
  // Dernier envoi en cours, gardé pour que les tests puissent l'attendre.
  private pending: Promise<boolean> = Promise.resolve(true);

  // NestJS nous fournit la configuration.
  constructor(@Inject(ENV) private readonly env: Env) {}

  // Adresse de la route du site.
  private url(): string {
    // Adresse donnée, sinon celle du site public.
    return this.env.REVALIDATE_URL ?? `${this.env.PUBLIC_WEB_URL}/api/revalidate`;
  }

  // Prévient le site, sans attendre sa réponse : la publication est déjà enregistrée, et une
  // panne du site ne doit jamais la faire échouer.
  notify(contents: SiteContent[]): void {
    // On garde la promesse pour wait(), et on ne laisse jamais une erreur s'échapper.
    this.pending = this.send(contents);
  }

  // Attend la fin du dernier envoi (utile aux tests).
  wait(): Promise<boolean> {
    return this.pending;
  }

  // Envoie la demande et dit si le site l'a acceptée.
  async send(contents: SiteContent[]): Promise<boolean> {
    // Sans secret, la route du site refuserait : on n'envoie rien.
    const secret = this.env.REVALIDATE_SECRET;
    if (!secret) return false;
    // Corps validé avec le même schéma que le site : liste sans doublon.
    const body = siteRevalidationSchema.parse({ contents: [...new Set(contents)] });
    try {
      // Appel au site.
      const response = await fetch(this.url(), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          // Le secret voyage dans l'en-tête, jamais dans l'adresse (qui finit dans les journaux).
          authorization: `Bearer ${secret}`,
          // Même identifiant que la requête qui a publié, pour relier les deux journaux.
          'x-request-id': currentContext()?.requestId ?? crypto.randomUUID(),
        },
        body: JSON.stringify(body),
        // On n'attend pas indéfiniment un site éteint ou lent.
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Le site a répondu, mais pas favorablement (secret différent, route absente...).
      if (!response.ok) {
        this.logger.warn(`Le site a refusé le rafraîchissement (${response.status})`);
        return false;
      }
      // Demande acceptée.
      return true;
    } catch (error) {
      // Site injoignable ou trop lent : ses pages se mettront à jour toutes seules plus tard.
      this.logger.warn(
        `Site injoignable pour le rafraîchissement : ${error instanceof Error ? error.message : 'erreur'}`,
      );
      return false;
    }
  }
}
