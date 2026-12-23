// Nettoyage des textes : rien de personnel ni de secret ne doit passer.

// Fonctions testées.
import { scrubFilename, scrubPath, scrubText } from './scrub.js';

// Messages d'erreur.
describe('scrubText', () => {
  // Chaque ligne : un message et ce qu'il devient.
  it.each([
    // Courriel.
    ['Envoi refusé à awa.traore+test@ortm.ml', 'Envoi refusé à [courriel]'],
    // Adresses IP.
    ['connect ECONNREFUSED 10.12.0.4:5432', 'connect ECONNREFUSED [ip]:5432'],
    ['refus de 2001:db8::ff00:42:8329', 'refus de [ip]'],
    ['connect ECONNREFUSED ::1:5432', 'connect ECONNREFUSED [ip]'],
    // Identifiants d'une base.
    [
      'postgresql://ortm:s3cr3t@db.interne/ortm refuse',
      'postgresql://[identifiants]@db.interne/ortm refuse',
    ],
    // Jetons.
    ['Bearer abc.def-ghi refusé', 'Bearer [jeton] refusé'],
    ['jeton lu : eyJhbGciOiJI.eyJzdWIiOiIx.c2lnbmF0dXJl', 'jeton lu : [jeton]'],
    ['clé 9f8e7d6c5b4a39281706f5e4d3c2b1a0 inconnue', 'clé [jeton] inconnue'],
    ['password=Azerty123! refusé', 'password=[masqué] refusé'],
    // Valeur recopiée par PostgreSQL.
    [
      'invalid input syntax for type uuid: "Moussa"',
      'invalid input syntax for type uuid: [valeur]',
    ],
    // Compte.
    ['compte 0199b1c2-1111-7222-8333-444455556666 absent', 'compte [id] absent'],
    // Téléphone.
    ['rappeler le +223 76 12 34 56', 'rappeler le [numéro]'],
    // Paramètres d'une adresse.
    [
      'GET https://ortm.ml/recherche?q=awa échoue',
      'GET https://ortm.ml/recherche?[paramètres] échoue',
    ],
  ])('nettoie « %s »', (message, expected) => {
    expect(scrubText(message)).toBe(expected);
  });

  // Prisma recopie la requête et ses données dans les lignes suivantes.
  it('ne garde que la première ligne écrite', () => {
    const message =
      '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: { displayName: "Awa" }\n}';
    expect(scrubText(message)).toBe('Invalid `prisma.user.create()` invocation:');
  });

  // Un message utile reste lisible.
  it('laisse intacts les messages ordinaires', () => {
    for (const message of [
      "Cannot read properties of undefined (reading 'title')",
      'fetch failed',
      'Une transaction a duré 5000 ms (limite 3000 ms)',
    ])
      expect(scrubText(message)).toBe(message);
  });

  // Valeurs inattendues et textes énormes.
  it('accepte n’importe quelle valeur et borne la longueur', () => {
    expect(scrubText(undefined)).toBe('');
    expect(scrubText('a'.repeat(5000))).toHaveLength(301);
  });
});

// Chemins des pages.
describe('scrubPath', () => {
  it('retire le domaine, les paramètres et les identifiants', () => {
    expect(scrubPath('https://ortm.ml/articles/un-titre?utm=x#haut')).toBe('/articles/un-titre');
    expect(scrubPath('/comptes/0199b1c2-1111-7222-8333-444455556666/droits')).toBe(
      '/comptes/[id]/droits',
    );
    expect(scrubPath('')).toBe('/');
  });
});

// Fichiers de la pile d'appels.
describe('scrubFilename', () => {
  it('ne montre ni la session Windows ni le dossier du serveur', () => {
    expect(scrubFilename('C:\\Users\\Moussa\\ortm\\apps\\api\\dist\\main.js')).toBe(
      'apps/api/dist/main.js',
    );
    expect(scrubFilename('file:///home/deploy/site/node_modules/pg/lib/client.js')).toBe(
      'node_modules/pg/lib/client.js',
    );
    expect(scrubFilename('/home/deploy/secret.js')).toBe('secret.js');
    expect(scrubFilename('node:internal/process/task_queues')).toBe(
      'node:internal/process/task_queues',
    );
    expect(scrubFilename('https://ortm.ml/_next/static/chunks/a.js?v=1')).toBe(
      '/_next/static/chunks/a.js',
    );
  });
});
