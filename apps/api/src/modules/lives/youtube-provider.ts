// Adaptateur YouTube : API YouTube Data v3 et YouTube Live Streaming, via HTTPS.
// Autorisation : OAuth 2.0 du compte propriétaire de la chaîne ORTM (les comptes de service
// Google ne sont pas acceptés par l'API de direct).

// Erreurs.
import { badGateway, conflict } from '../../common/errors.js';
// Contrat.
import type {
  BroadcastInput,
  BroadcastPhase,
  BroadcastRef,
  BroadcastState,
  IngestInfo,
  LiveProvider,
} from './live-provider.js';

// Identifiants OAuth.
export interface YouTubeCredentials {
  // Identifiant client.
  clientId: string;
  // Secret client.
  clientSecret: string;
  // Jeton de rafraîchissement.
  refreshToken: string;
  // Visibilité des directs créés (« unlisted » pour un essai avec un compte personnel).
  privacy?: 'public' | 'unlisted';
}

// Adresse de l'API.
const API = 'https://www.googleapis.com/youtube/v3';
// Adresse d'échange des jetons.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
// Délai maximal d'un appel.
const TIMEOUT_MS = 10_000;

// Forme partielle d'une réponse de liste.
interface ListResponse<T> {
  // Éléments.
  items?: T[];
}

// Forme partielle d'un direct.
interface Broadcast {
  // Identifiant.
  id: string;
  // Dates.
  snippet?: { actualStartTime?: string; actualEndTime?: string };
  // Statut.
  status?: { lifeCycleStatus?: string };
}

// Forme partielle d'un flux.
interface Stream {
  // Identifiant.
  id: string;
  // Paramètres d'envoi.
  cdn?: {
    ingestionInfo?: {
      rtmpsIngestionAddress?: string;
      ingestionAddress?: string;
      streamName?: string;
    };
  };
  // Réception.
  status?: { streamStatus?: string };
}

// Forme partielle d'une vidéo.
interface Video {
  // Visibilité et traitement.
  status?: { uploadStatus?: string; privacyStatus?: string; embeddable?: boolean };
}

// On traduit les statuts YouTube.
const PHASES: Record<string, BroadcastPhase> = {
  created: 'pret',
  ready: 'pret',
  testStarting: 'test',
  testing: 'test',
  liveStarting: 'direct',
  live: 'direct',
  complete: 'termine',
  revoked: 'absent',
};

// Adaptateur YouTube.
export class YouTubeLiveProvider implements LiveProvider {
  // Jeton d'accès en mémoire.
  private token: { value: string; expiresAt: number } | null = null;

  // Dépendances : identifiants et client HTTP (remplaçable dans les tests).
  constructor(
    private readonly credentials: YouTubeCredentials,
    private readonly http: typeof fetch = fetch,
  ) {}

  // Obtient un jeton d'accès, renouvelé une minute avant son expiration.
  private async accessToken(): Promise<string> {
    // Jeton encore valable.
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    // Échange.
    const response = await this.http(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
        refresh_token: this.credentials.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      // Réseau indisponible.
      throw badGateway('YouTube est injoignable', 'YOUTUBE_INJOIGNABLE');
    });
    // Autorisation révoquée ou mal configurée ; la réponse n'est jamais journalisée.
    if (!response.ok) throw badGateway('Autorisation YouTube refusée', 'YOUTUBE_AUTORISATION');
    // Jeton reçu.
    const data = (await response.json()) as { access_token: string; expires_in: number };
    // Mémorisation.
    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    // Valeur.
    return data.access_token;
  }

  // Appelle l'API.
  private async call<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    params: Record<string, string>,
    body?: unknown,
  ): Promise<T> {
    // Requête autorisée.
    const response = await this.http(`${API}/${path}?${new URLSearchParams(params)}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => {
      // Réseau indisponible.
      throw badGateway('YouTube est injoignable', 'YOUTUBE_INJOIGNABLE');
    });
    // Suppression sans contenu.
    if (response.status === 204) return undefined as T;
    // Tout s’est bien passé.
    if (response.ok) return (await response.json()) as T;
    // Motif technique fourni par YouTube.
    const payload = (await response.json().catch(() => ({}))) as {
      error?: { errors?: { reason?: string }[] };
    };
    // Motif.
    const reason = payload.error?.errors?.[0]?.reason ?? `HTTP ${response.status}`;
    // L'encodeur n'envoie rien.
    if (reason === 'errorStreamInactive')
      throw conflict('Aucune image reçue : démarrez l’encodeur', 'FLUX_ABSENT');
    // Transition impossible.
    if (reason === 'invalidTransition' || reason === 'redundantTransition')
      throw conflict(`YouTube refuse cette étape (${reason})`, 'YOUTUBE_TRANSITION');
    // Quota journalier atteint.
    if (reason === 'quotaExceeded')
      throw badGateway('Quota YouTube atteint pour aujourd’hui', 'YOUTUBE_QUOTA');
    // Autre refus.
    throw badGateway(`YouTube a refusé la demande (${reason})`, 'YOUTUBE_REFUS');
  }

  // Crée le direct, le flux, puis les relie.
  async create(input: BroadcastInput): Promise<BroadcastRef> {
    // Direct public, archivé et intégrable.
    const broadcast = await this.call<Broadcast>(
      'POST',
      'liveBroadcasts',
      { part: 'snippet,status,contentDetails' },
      {
        snippet: {
          title: input.title,
          description: input.description,
          scheduledStartTime: input.scheduledStartAt.toISOString(),
        },
        status: {
          privacyStatus: this.credentials.privacy ?? 'public',
          selfDeclaredMadeForKids: false,
        },
        contentDetails: {
          // Enregistrement dès le début : condition du replay obligatoire.
          recordFromStart: true,
          // Retour en arrière pendant le direct.
          enableDvr: true,
          // Lecture sur le site de l'ORTM.
          enableEmbed: true,
          // Une micro-coupure réseau ne doit pas terminer le direct.
          enableAutoStop: false,
          enableAutoStart: false,
          // Aperçu privé permettant la phase de test.
          monitorStream: { enableMonitorStream: true },
        },
      },
    );
    // Flux à définition variable, non réutilisable : une clé par direct.
    const stream = await this.call<Stream>(
      'POST',
      'liveStreams',
      { part: 'snippet,cdn,contentDetails' },
      {
        snippet: { title: `ORTM ${broadcast.id}` },
        cdn: { frameRate: 'variable', resolution: 'variable', ingestionType: 'rtmp' },
        contentDetails: { isReusable: false },
      },
    );
    // Liaison.
    await this.call('POST', 'liveBroadcasts/bind', {
      part: 'id',
      id: broadcast.id,
      streamId: stream.id,
    });
    // Références.
    return { externalId: broadcast.id, streamId: stream.id };
  }

  // Lit un flux.
  private async stream(id: string, part: string): Promise<Stream> {
    // On fait l’appel.
    const data = await this.call<ListResponse<Stream>>('GET', 'liveStreams', { part, id });
    // S’il n’existe pas, on s’arrête là.
    if (!data.items?.[0]) throw badGateway('Flux YouTube introuvable', 'YOUTUBE_FLUX');
    // On envoie le fichier en flux.
    return data.items[0];
  }

  // Paramètres d'envoi, lus à la demande et jamais enregistrés.
  async ingest(ref: BroadcastRef): Promise<IngestInfo> {
    // On lit.
    const info = (await this.stream(ref.streamId, 'cdn')).cdn?.ingestionInfo;
    // Adresse chiffrée de préférence.
    const serverUrl = info?.rtmpsIngestionAddress ?? info?.ingestionAddress;
    // Incomplet.
    if (!serverUrl || !info?.streamName)
      throw badGateway('Paramètres YouTube incomplets', 'YOUTUBE_FLUX');
    // Paramètres.
    return { serverUrl, streamKey: info.streamName };
  }

  // Réception d'images.
  async isReceiving(ref: BroadcastRef): Promise<boolean> {
    // On lit.
    return (await this.stream(ref.streamId, 'status')).status?.streamStatus === 'active';
  }

  // Change l'étape d'un direct.
  private async transition(id: string, broadcastStatus: string): Promise<void> {
    // On fait l’appel.
    await this.call('POST', 'liveBroadcasts/transition', {
      part: 'status',
      id,
      broadcastStatus,
    });
  }

  // Test privé.
  test(externalId: string): Promise<void> {
    // Étape.
    return this.transition(externalId, 'testing');
  }

  // Diffusion publique.
  start(externalId: string): Promise<void> {
    // Étape.
    return this.transition(externalId, 'live');
  }

  // Fin.
  complete(externalId: string): Promise<void> {
    // Étape.
    return this.transition(externalId, 'complete');
  }

  // Abandon d'un direct jamais diffusé.
  async cancel(externalId: string): Promise<void> {
    // Suppression chez YouTube.
    await this.call('DELETE', 'liveBroadcasts', { id: externalId });
  }

  // Constat complet : direct et vidéo.
  async state(externalId: string): Promise<BroadcastState> {
    // Direct et vidéo portent le même identifiant.
    const [broadcasts, videos] = await Promise.all([
      this.call<ListResponse<Broadcast>>('GET', 'liveBroadcasts', {
        part: 'snippet,status',
        id: externalId,
      }),
      this.call<ListResponse<Video>>('GET', 'videos', { part: 'status', id: externalId }),
    ]);
    // Direct.
    const broadcast = broadcasts.items?.[0];
    // Vidéo.
    const video = videos.items?.[0];
    // Supprimé chez YouTube.
    if (!broadcast && !video)
      return { phase: 'absent', startedAt: null, endedAt: null, replayReady: false };
    // Convertit une date facultative.
    const date = (value?: string) => (value ? new Date(value) : null);
    // On retourne ce qu’on a obtenu.
    return {
      // Une vidéo sans direct est forcément une archive.
      phase: PHASES[broadcast?.status?.lifeCycleStatus ?? 'complete'] ?? 'pret',
      startedAt: date(broadcast?.snippet?.actualStartTime),
      endedAt: date(broadcast?.snippet?.actualEndTime),
      // Archive traitée, visible et intégrable.
      replayReady:
        video?.status?.uploadStatus === 'processed' &&
        video.status.privacyStatus !== 'private' &&
        video.status.embeddable === true,
    };
  }
}
