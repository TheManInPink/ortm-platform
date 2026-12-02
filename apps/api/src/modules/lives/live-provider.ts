// Port « fournisseur de direct » et adaptateur de simulation.
// Le métier ne connaît que ce contrat : YouTube pourra être remplacé sans toucher au reste.

// Génération d'identifiants.
import { randomBytes } from 'node:crypto';

// Jeton d'injection NestJS.
export const LIVE_PROVIDER = Symbol('LIVE_PROVIDER');

// Informations nécessaires à la création d'un direct.
export interface BroadcastInput {
  // Titre public.
  title: string;
  // Description publique.
  description: string;
  // Début prévu.
  scheduledStartAt: Date;
}

// Identifiants renvoyés par le fournisseur.
export interface BroadcastRef {
  // Vidéo : la même pour le direct et le replay.
  externalId: string;
  // Flux technique.
  streamId: string;
}

// Paramètres à saisir dans l'encodeur (OBS, vMix, régie).
export interface IngestInfo {
  // Adresse d'envoi.
  serverUrl: string;
  // Clé secrète.
  streamKey: string;
}

// Phase constatée chez le fournisseur.
export type BroadcastPhase = 'absent' | 'pret' | 'test' | 'direct' | 'termine';

// État constaté chez le fournisseur.
export interface BroadcastState {
  // Phase.
  phase: BroadcastPhase;
  // Début réel.
  startedAt: Date | null;
  // Fin réelle.
  endedAt: Date | null;
  // Vrai si l'archive est lisible et intégrable sur le site.
  replayReady: boolean;
}

// Contrat de tout fournisseur.
export interface LiveProvider {
  // Crée le direct et son flux.
  create(input: BroadcastInput): Promise<BroadcastRef>;
  // Lit les paramètres d'envoi.
  ingest(ref: BroadcastRef): Promise<IngestInfo>;
  // Indique si l'encodeur envoie des images.
  isReceiving(ref: BroadcastRef): Promise<boolean>;
  // Passe en test privé.
  test(externalId: string): Promise<void>;
  // Passe en public.
  start(externalId: string): Promise<void>;
  // Termine la diffusion.
  complete(externalId: string): Promise<void>;
  // Abandonne un direct jamais diffusé.
  cancel(externalId: string): Promise<void>;
  // Constate l'état.
  state(externalId: string): Promise<BroadcastState>;
}

// Simulation en mémoire pour le développement et les tests (interdite en production).
export class FakeLiveProvider implements LiveProvider {
  // Directs simulés.
  readonly broadcasts = new Map<string, BroadcastState & { receiving: boolean }>();

  // Crée un direct simulé.
  async create(): Promise<BroadcastRef> {
    // Identifiant au format YouTube (11 caractères).
    const externalId = randomBytes(8).toString('base64url').slice(0, 11);
    // État initial : l'encodeur simulé est déjà prêt.
    this.broadcasts.set(externalId, {
      phase: 'pret',
      startedAt: null,
      endedAt: null,
      replayReady: false,
      receiving: true,
    });
    // Références.
    return { externalId, streamId: `flux-${externalId}` };
  }

  // Paramètres simulés.
  async ingest(ref: BroadcastRef): Promise<IngestInfo> {
    // Valeurs factices reconnaissables.
    return { serverUrl: 'rtmp://simulation.invalid/live', streamKey: `simulation-${ref.streamId}` };
  }

  // Réception simulée.
  async isReceiving(ref: BroadcastRef): Promise<boolean> {
    // Vrai par défaut.
    return this.broadcasts.get(ref.externalId)?.receiving ?? true;
  }

  // Modifie un direct simulé.
  private patch(externalId: string, change: Partial<BroadcastState>): void {
    // État courant.
    const current = this.broadcasts.get(externalId);
    // Les directs oubliés après un redémarrage sont ignorés.
    if (current) Object.assign(current, change);
  }

  // Test.
  async test(externalId: string): Promise<void> {
    // Phase de test.
    this.patch(externalId, { phase: 'test' });
  }

  // Début.
  async start(externalId: string): Promise<void> {
    // Phase publique.
    this.patch(externalId, { phase: 'direct', startedAt: new Date() });
  }

  // Fin.
  async complete(externalId: string): Promise<void> {
    // L'archive n'est pas encore prête, comme chez YouTube.
    this.patch(externalId, { phase: 'termine', endedAt: new Date() });
  }

  // Abandon.
  async cancel(externalId: string): Promise<void> {
    // On supprime.
    this.broadcasts.delete(externalId);
  }

  // Constat.
  async state(externalId: string): Promise<BroadcastState> {
    // État connu.
    const current = this.broadcasts.get(externalId);
    // Mémoire perdue après un redémarrage : considéré comme terminé et archivé.
    if (!current) return { phase: 'termine', startedAt: null, endedAt: null, replayReady: true };
    // Copie.
    return { ...current };
  }
}
