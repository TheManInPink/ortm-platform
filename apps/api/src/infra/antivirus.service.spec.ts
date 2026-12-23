// Tests du client ClamAV, face à un faux démon local qui parle le même protocole.

// Serveur TCP muet, pour le délai dépassé.
import { createServer, type AddressInfo } from 'node:net';
// Flux de test.
import { Readable } from 'node:stream';
// Faux démon.
import {
  FAKE_VIRUS_MARKER,
  FAKE_VIRUS_NAME,
  startFakeClamd,
  type FakeClamd,
} from '../../test/fake-clamd.js';
// Fonctions testées.
import { clamdPing, clamdScan } from './antivirus.service.js';

// Faux démon partagé par les tests.
let clamd: FakeClamd;
beforeAll(async () => {
  clamd = await startFakeClamd();
});
afterAll(() => clamd.close());
// Démon en état de marche avant chaque test.
beforeEach(() => {
  clamd.broken = false;
  clamd.received.length = 0;
});

// Réglages de connexion au faux démon.
const options = () => ({ host: '127.0.0.1', port: clamd.port, timeoutMs: 2000 });

describe('analyse antivirus (clamd)', () => {
  // Fichier sain.
  it('déclare sain un fichier sans virus', async () => {
    expect(await clamdScan(options(), Buffer.from('%PDF-1.4 bonjour'))).toEqual({ clean: true });
  });

  // Fichier infecté.
  it('renvoie le nom du virus trouvé', async () => {
    // Contenu avec le texte reconnu par le faux démon.
    const result = await clamdScan(options(), Buffer.from(`début ${FAKE_VIRUS_MARKER} fin`));
    expect(result).toEqual({ clean: false, signature: FAKE_VIRUS_NAME });
  });

  // Gros fichier : plusieurs morceaux, recollés à l'identique.
  it('envoie un gros fichier en plusieurs morceaux sans le modifier', async () => {
    // 200 Kio : quatre morceaux de 64 Kio au plus.
    const big = Buffer.alloc(200 * 1024, 7);
    expect(await clamdScan(options(), big)).toEqual({ clean: true });
    expect(Buffer.compare(clamd.received[0] ?? Buffer.alloc(0), big)).toBe(0);
  });

  // Flux (fichier lu depuis le stockage).
  it('accepte aussi un flux', async () => {
    // Le texte reconnu est coupé en deux morceaux du flux.
    const stream = Readable.from([
      Buffer.from('xx EICAR-STANDARD-'),
      Buffer.from('ANTIVIRUS-TEST-FILE yy'),
    ]);
    expect(await clamdScan(options(), stream)).toEqual({
      clean: false,
      signature: FAKE_VIRUS_NAME,
    });
  });

  // PING.
  it('vérifie que le démon répond', async () => {
    expect(await clamdPing(options())).toBe(true);
  });

  // Panne : une erreur, pour que la file retente plus tard.
  it('lève une erreur si le démon coupe la connexion sans répondre', async () => {
    clamd.broken = true;
    // Selon le moment de la coupure : réponse vide (« inattendue ») ou connexion réinitialisée.
    await expect(clamdScan(options(), Buffer.from('x'))).rejects.toThrow();
  });

  // Démon absent.
  it('lève une erreur si le démon est injoignable', async () => {
    // Port fermé (le port 1 n'écoute jamais en local).
    await expect(clamdScan({ ...options(), port: 1 }, Buffer.from('x'))).rejects.toThrow();
  });

  // Démon muet.
  it('abandonne après le délai maximal', async () => {
    // Serveur qui accepte la connexion et ne répond jamais.
    const silent = createServer(() => undefined);
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const port = (silent.address() as AddressInfo).port;
    try {
      await expect(
        clamdScan({ host: '127.0.0.1', port, timeoutMs: 200 }, Buffer.from('x')),
      ).rejects.toThrow(/à temps/);
    } finally {
      // Connexions coupées, puis arrêt.
      silent.close();
    }
  });
});
