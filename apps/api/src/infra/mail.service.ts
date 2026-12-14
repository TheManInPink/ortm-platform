// Envoi de courriels : SMTP en production, journal en développement, mémoire en test.

// Outils NestJS.
import { Inject, Injectable, Logger } from '@nestjs/common';
// Client SMTP libre.
import { createTransport, type Transporter } from 'nodemailer';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Message à envoyer.
export interface MailMessage {
  // Destinataire.
  to: string;
  // Objet.
  subject: string;
  // Corps en texte simple (lisible partout, aucun pistage).
  text: string;
  // En-têtes en plus, par exemple List-Unsubscribe pour la lettre d'information.
  headers?: Record<string, string>;
}

// Service d'envoi.
@Injectable()
export class MailService {
  // Journal technique.
  private readonly logger = new Logger('Courriel');
  // Client SMTP, absent hors production.
  private readonly transport: Transporter | null;
  // Messages conservés en mémoire pour les tests.
  readonly outbox: MailMessage[] = [];
  // Adresses refusées en mode mémoire : les tests simulent ainsi une panne du serveur.
  readonly refused = new Set<string>();

  // Prépare le client selon la configuration.
  constructor(@Inject(ENV) private readonly env: Env) {
    // Client SMTP seulement si demandé.
    this.transport =
      env.MAIL_DRIVER === 'smtp'
        ? createTransport({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            // Port 465 : chiffrement immédiat ; sinon STARTTLS.
            secure: env.SMTP_PORT === 465,
            // Refuse l'envoi en clair en production.
            requireTLS: env.NODE_ENV === 'production',
            // Authentification facultative (serveur local).
            ...(env.SMTP_USER
              ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } }
              : {}),
          })
        : null;
  }

  // Envoie un message ; une panne de messagerie ne fait jamais échouer l'action métier.
  async send(message: MailMessage): Promise<void> {
    try {
      // Envoi réel.
      await this.deliver(message);
    } catch (error) {
      // Aucun contenu ni destinataire dans le journal.
      this.logger.error(`Échec d'envoi : ${error instanceof Error ? error.message : 'inconnu'}`);
    }
  }

  // Envoie un message et lève une erreur en cas d'échec : la file de tâches s'en sert pour
  // réessayer plus tard (lettre d'information).
  async deliver(message: MailMessage): Promise<void> {
    // Mode test.
    if (this.env.MAIL_DRIVER === 'memory') {
      // Panne simulée pour cette adresse.
      if (this.refused.has(message.to)) throw new Error('Serveur de courriel indisponible (test)');
      // Conservation en mémoire.
      this.outbox.push(message);
      // Fin.
      return;
    }
    // Mode développement : le contenu est affiché au développeur.
    if (!this.transport) {
      // Journalisation locale.
      this.logger.log(`À : ${message.to}\nObjet : ${message.subject}\n${message.text}`);
      // Fin.
      return;
    }
    // Mode production : l'erreur éventuelle remonte à l'appelant.
    await this.transport.sendMail({ from: this.env.MAIL_FROM, ...message });
  }
}
