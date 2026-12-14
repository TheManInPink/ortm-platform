// Faux démon ClamAV pour les tests : il parle le même protocole que clamd (PING et INSTREAM)
// sur un port local, sans base de signatures. Un contenu qui contient le texte du fichier de
// test EICAR est déclaré infecté. Le vrai fichier EICAR n'est jamais écrit dans le dépôt : un
// antivirus sur le poste du développeur le mettrait en quarantaine.

// Serveur TCP.
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';

// Texte reconnu comme virus (un morceau du fichier EICAR, inoffensif à lui seul).
export const FAKE_VIRUS_MARKER = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';
// Nom renvoyé, comme le ferait ClamAV.
export const FAKE_VIRUS_NAME = 'Eicar-Test-Signature';

// Faux démon démarré.
export interface FakeClamd {
  // Port d'écoute.
  port: number;
  // Contenus reçus (pour vérifier ce que l'API a envoyé).
  received: Buffer[];
  // Vrai : le démon coupe la connexion sans répondre (panne simulée).
  broken: boolean;
  // Arrêt du serveur.
  close: () => Promise<void>;
}

// Traite une connexion : lit la commande, puis les morceaux d'INSTREAM.
function handle(socket: Socket, state: FakeClamd): void {
  // Octets reçus mais pas encore lus.
  let pending = Buffer.alloc(0);
  // Commande lue (« zPING », « zINSTREAM »), ou null tant qu'elle n'est pas complète.
  let command: string | null = null;
  // Morceaux du fichier reçus.
  const parts: Buffer[] = [];
  socket.on('data', (chunk: Buffer) => {
    // Panne simulée : connexion coupée sans réponse.
    if (state.broken) {
      socket.destroy();
      return;
    }
    pending = Buffer.concat([pending, chunk]);
    // Commande terminée par un octet nul.
    if (command === null) {
      const end = pending.indexOf(0);
      if (end < 0) return;
      command = pending.subarray(0, end).toString('utf8');
      pending = pending.subarray(end + 1);
    }
    // PING : réponse immédiate.
    if (command === 'zPING') {
      socket.end('PONG\0');
      return;
    }
    // Commande inconnue.
    if (command !== 'zINSTREAM') {
      socket.end('UNKNOWN COMMAND\0');
      return;
    }
    // Morceaux : longueur sur 4 octets, puis données ; une longueur nulle termine le fichier.
    while (pending.length >= 4) {
      const size = pending.readUInt32BE(0);
      if (size === 0) {
        // Fichier complet : verdict.
        const file = Buffer.concat(parts);
        state.received.push(file);
        const infected = file.includes(FAKE_VIRUS_MARKER);
        socket.end(infected ? `stream: ${FAKE_VIRUS_NAME} FOUND\0` : 'stream: OK\0');
        return;
      }
      // Morceau pas encore reçu en entier.
      if (pending.length < 4 + size) return;
      parts.push(pending.subarray(4, 4 + size));
      pending = pending.subarray(4 + size);
    }
  });
  // Une connexion coupée par l'autre côté n'est pas une erreur du test.
  socket.on('error', () => undefined);
}

// Démarre un faux démon sur un port libre.
export async function startFakeClamd(): Promise<FakeClamd> {
  // État partagé avec le test.
  const state: FakeClamd = {
    port: 0,
    received: [],
    broken: false,
    close: () => Promise.resolve(),
  };
  // Serveur.
  const server: Server = createServer((socket) => handle(socket, state));
  // Écoute sur un port choisi par le système.
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  state.port = (server.address() as AddressInfo).port;
  // Arrêt.
  state.close = () => new Promise<void>((resolve) => server.close(() => resolve()));
  return state;
}
