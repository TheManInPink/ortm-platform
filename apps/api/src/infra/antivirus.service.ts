// Analyse antivirus avec ClamAV. L'API parle directement au démon clamd par le réseau, avec la
// commande INSTREAM : le fichier est envoyé par morceaux, clamd répond « OK » ou le nom du virus.
// Aucun fichier temporaire n'est écrit, et clamd peut tourner sur une autre machine.
// Protocole : https://docs.clamav.net/manual/Usage/Scanning.html#clamd

// Connexion TCP.
import { connect, type Socket } from 'node:net';
// Type de flux.
import type { Readable } from 'node:stream';
// Outils NestJS.
import { Inject, Injectable } from '@nestjs/common';
// Configuration.
import { ENV, type Env } from '../config/env.js';

// Résultat d'une analyse.
export type ScanResult =
  // Aucun virus trouvé.
  | { clean: true }
  // Virus trouvé, avec le nom donné par ClamAV (par exemple « Eicar-Signature »).
  | { clean: false; signature: string };

// Taille d'un morceau envoyé à clamd (64 Kio).
const CHUNK = 64 * 1024;

// Adresse et délai du démon.
export interface ClamdOptions {
  host: string;
  port: number;
  timeoutMs: number;
}

// Envoie une commande à clamd et renvoie sa réponse complète (terminée par un octet nul).
// « body » écrit le contenu éventuel après la commande.
function talk(
  options: ClamdOptions,
  command: string,
  body?: (socket: Socket) => Promise<void>,
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Morceaux de la réponse.
    const chunks: Buffer[] = [];
    // Connexion au démon.
    const socket = connect({ host: options.host, port: options.port });
    // Délai maximal d'inactivité.
    socket.setTimeout(options.timeoutMs);
    // Fin de l'échange, dans tous les cas.
    const finish = (error?: Error) => {
      socket.destroy();
      if (error) reject(error);
      else resolve(Buffer.concat(chunks).toString('utf8').replace(/\0+$/, '').trim());
    };
    // Réponse du démon.
    socket.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
      // Les commandes préfixées par « z » se terminent par un octet nul.
      if (chunk.includes(0)) finish();
    });
    // Erreurs réseau et délai dépassé.
    socket.on('error', (error) => finish(error));
    socket.on('timeout', () => finish(new Error('ClamAV ne répond pas à temps')));
    // Connexion fermée sans réponse complète.
    socket.on('end', () => finish());
    // Une fois connecté : commande, puis contenu éventuel.
    socket.on('connect', () => {
      socket.write(`z${command}\0`);
      if (body) body(socket).catch((error: unknown) => finish(error as Error));
    });
  });
}

// Écrit un morceau au format attendu par INSTREAM : longueur sur 4 octets, puis les données.
function writeChunk(socket: Socket, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    // Longueur en ordre réseau (gros-boutiste).
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length, 0);
    // Les deux parties d'un seul coup ; on attend que le tampon se vide si besoin.
    socket.write(Buffer.concat([size, data]), (error) => (error ? reject(error) : resolve()));
  });
}

// Analyse un contenu avec clamd. Lève une erreur si le démon est injoignable ou répond mal :
// la tâche sera alors retentée par la file.
export async function clamdScan(
  options: ClamdOptions,
  content: Readable | Buffer,
): Promise<ScanResult> {
  // Réponse du démon.
  const reply = await talk(options, 'INSTREAM', async (socket) => {
    // Un tampon est découpé, un flux est lu tel quel.
    if (Buffer.isBuffer(content)) {
      for (let start = 0; start < content.length; start += CHUNK)
        await writeChunk(socket, content.subarray(start, start + CHUNK));
    } else {
      for await (const chunk of content)
        await writeChunk(socket, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
    }
    // Un morceau de longueur nulle marque la fin du fichier.
    socket.write(Buffer.alloc(4));
  });
  // « stream: OK » : rien trouvé.
  if (reply.endsWith('OK') && !reply.includes('FOUND')) return { clean: true };
  // « stream: Eicar-Signature FOUND » : virus trouvé.
  const found = /^stream: (.+) FOUND$/.exec(reply);
  if (found?.[1]) return { clean: false, signature: found[1] };
  // Autre réponse (« INSTREAM size limit exceeded. ERROR »…) : erreur, à retenter ou à corriger.
  throw new Error(`Réponse inattendue de ClamAV : ${reply.slice(0, 200)}`);
}

// Vérifie que clamd répond (« PING » → « PONG »).
export async function clamdPing(options: ClamdOptions): Promise<boolean> {
  // Réponse attendue : « PONG ».
  return (await talk(options, 'PING')) === 'PONG';
}

// Service d'analyse.
@Injectable()
export class AntivirusService {
  // Adresse du démon.
  private readonly options: ClamdOptions;

  // Configuration.
  constructor(@Inject(ENV) private readonly env: Env) {
    // Paramètres de connexion.
    this.options = {
      host: env.CLAMAV_HOST,
      port: env.CLAMAV_PORT,
      timeoutMs: env.CLAMAV_TIMEOUT_MS,
    };
  }

  // Vrai si l'antivirus est branché.
  get enabled(): boolean {
    // Pilote choisi.
    return this.env.ANTIVIRUS_DRIVER === 'clamav';
  }

  // Analyse un contenu.
  scan(content: Readable | Buffer): Promise<ScanResult> {
    // Envoi au démon.
    return clamdScan(this.options, content);
  }

  // Le démon répond-il ?
  ping(): Promise<boolean> {
    // Simple aller-retour.
    return clamdPing(this.options);
  }
}
