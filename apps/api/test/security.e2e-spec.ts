// Sécurité : refus par défaut, authentification, sessions, MFA, rôles et permissions.

// Documentation OpenAPI : sert d'inventaire exhaustif des routes.
import { buildOpenApi } from '../src/app/configure-app.js';
// Génération de codes TOTP.
import { generate } from 'otplib';
// Outils de test.
import { Harness, PASSWORD, type TestUser } from './harness.js';

// L’environnement de test.
let h: Harness;
// On démarre l’application une seule fois.
beforeAll(async () => {
  // Application.
  h = await Harness.start();
});
// Arrêt.
afterAll(() => h?.stop());
// On repart de données propres.
beforeEach(() => h.reset());

// Seules routes ouvertes sans authentification : toute nouvelle route publique doit être ajoutée ici
// volontairement, sinon ce test échoue.
const PUBLIC_ROUTES = [
  'get /api/v1/articles',
  'get /api/v1/articles/{slug}',
  'get /api/v1/categories',
  'get /api/v1/channels',
  'get /api/v1/channels/{slug}',
  'get /api/v1/communiques',
  'get /api/v1/communiques/archive',
  'get /api/v1/communiques/{slug}',
  'get /api/v1/communiques/{slug}/download',
  'get /api/v1/documents',
  'get /api/v1/documents/{id}/download',
  'get /api/v1/files/signed',
  'get /api/v1/health/live',
  'get /api/v1/health/ready',
  'get /api/v1/home',
  'get /api/v1/lives',
  'get /api/v1/lives/current',
  'get /api/v1/lives/{slug}',
  'get /api/v1/media/{id}/content',
  'get /api/v1/newscast-slots',
  'get /api/v1/newscasts',
  'get /api/v1/programs',
  'get /api/v1/programs/{slug}',
  'get /api/v1/redirects/resolve',
  'get /api/v1/regions',
  'get /api/v1/replays',
  'get /api/v1/settings',
  'post /api/v1/auth/login',
  'post /api/v1/auth/password/forgot',
  'post /api/v1/auth/password/reset',
  'post /api/v1/auth/refresh',
  'post /api/v1/newsletter/confirm',
  'post /api/v1/newsletter/one-click',
  'post /api/v1/newsletter/subscribe',
  'post /api/v1/newsletter/unsubscribe',
  // Ouverte au sens des comptes, mais réservée au serveur du site (secret partagé).
  'post /api/v1/web-vitals',
];

// Liste toutes les routes déclarées.
function allRoutes(): { method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string }[] {
  // Document.
  const { paths } = buildOpenApi(h.app);
  // Mise à plat.
  return Object.entries(paths).flatMap(([path, operations]) =>
    Object.keys(operations as object).map((method) => ({ method: method as 'get', path })),
  );
}

// Remplace les paramètres d'URL par des valeurs plausibles.
const concrete = (path: string) =>
  path
    .replace(/\{(id|episodeId)\}/g, '01890000-0000-7000-8000-000000000000')
    .replace('{code}', 'ADMIN')
    .replace('{slug}', 'inconnu');

// Refus par défaut.
describe('refus par défaut', () => {
  // Inventaire exhaustif.
  it('exige une authentification sur TOUTES les routes non listées comme publiques', async () => {
    // Routes protégées.
    const routes = allRoutes().filter(
      ({ method, path }) => !PUBLIC_ROUTES.includes(`${method} ${path}`),
    );
    // Garde-fou : l'inventaire n'est pas vide.
    expect(routes.length).toBeGreaterThan(40);
    // Chaque route.
    for (const { method, path } of routes) {
      // Sans jeton.
      const response = await h.http[method](concrete(path)).send({});
      // Sinon, c’est refusé.
      expect(`${method} ${path} ${response.status}`).toBe(`${method} ${path} 401`);
    }
  });

  // Liste publique à jour.
  it('ne contient aucune route publique imprévue ou disparue', () => {
    // Toutes les routes.
    const known = new Set(allRoutes().map(({ method, path }) => `${method} ${path}`));
    // Chaque route publique existe.
    for (const route of PUBLIC_ROUTES) expect(known).toContain(route);
  });

  // Compte sans droit.
  it('refuse toute administration à un personnel sans permission', async () => {
    // Compte.
    const staff = await h.user('PERSONNEL');
    // Routes d'administration, hors listes personnelles filtrées par le service. Un média se
    // supprime ou s'ouvre par lien signé s'il est à soi : le service répond 404 pour les autres.
    const routes = allRoutes().filter(
      ({ path }) =>
        path.startsWith('/api/v1/admin/') &&
        !path.startsWith('/api/v1/admin/articles') &&
        path !== '/api/v1/admin/media/{id}' &&
        path !== '/api/v1/admin/media/{id}/signed-url',
    );
    // Chaque route.
    for (const { method, path } of routes) {
      // Avec un jeton valide mais sans droit.
      const response = await h.as(staff)[method](concrete(path)).send({});
      // On refuse.
      expect(`${method} ${path} ${response.status}`).toBe(`${method} ${path} 403`);
    }
  });

  // Jetons falsifiés.
  it('refuse un jeton falsifié ou non signé', async () => {
    // Compte.
    const user = await h.user('ADMIN');
    // Parties du jeton.
    const [, payload] = user.token.split('.');
    // Algorithme « none ».
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${payload}.`;
    // Signature altérée.
    const altered = `${user.token.slice(0, -4)}AAAA`;
    // Chaque tentative.
    for (const token of [none, altered, 'abc', ''])
      await h.http.get('/api/v1/auth/me').set('authorization', `Bearer ${token}`).expect(401);
  });
});

// Connexion.
describe('connexion', () => {
  // Deux identifiants.
  it('accepte l’adresse ou le nom d’utilisateur, sans tenir compte de la casse', async () => {
    // Compte.
    const { username } = await h.user('JOURNALISTE');
    // Nom d'utilisateur.
    await h.login(username.toUpperCase()).expect(200);
    // Adresse.
    await h.login(`${username}@ORTM.test`).expect(200);
  });

  // Énumération impossible.
  it('renvoie la même erreur pour un compte inconnu, un mauvais mot de passe ou un compte suspendu', async () => {
    // Compte suspendu.
    const user = await h.user('JOURNALISTE');
    await h.prisma.client.user.update({ where: { id: user.id }, data: { status: 'SUSPENDU' } });
    // Compte actif.
    const active = await h.user('JOURNALISTE');
    // Trois tentatives.
    const responses = [
      await h.login('inconnu-total').expect(401),
      await h.login(active.username, 'mauvais mot de passe').expect(401),
      await h.login(user.username).expect(401),
    ];
    // Messages identiques.
    const bodies = responses.map(({ body }) => `${body.code} ${body.detail}`);
    expect(new Set(bodies).size).toBe(1);
  });

  // Blocage temporaire.
  it('bloque le compte après cinq échecs, même avec le bon mot de passe ensuite', async () => {
    // Compte.
    const { username } = await h.user('JOURNALISTE');
    // Cinq échecs.
    for (let i = 0; i < 5; i += 1) await h.login(username, 'faux').expect(401);
    // Bon mot de passe refusé.
    await h.login(username).expect(401);
    // Le blocage finit par expirer.
    await h.prisma.client.user.updateMany({
      where: { username },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });
    await h.login(username).expect(200);
  });

  // Historique.
  it('tient un historique de connexion par compte', async () => {
    // Compte.
    const user = await h.user('JOURNALISTE');
    await h.login(user.username, 'faux').expect(401);
    // Historique.
    const history = await h.as(user).get('/api/v1/auth/login-history').expect(200);
    expect(history.body.map((e: { success: boolean }) => e.success)).toEqual([false, true]);
  });

  // Aucune fuite.
  it('n’expose jamais d’empreinte ni de secret', async () => {
    // Compte.
    const admin = await h.user('ADMIN');
    // Réponses.
    const me = await h.as(admin).get('/api/v1/auth/me').expect(200);
    const list = await h.as(admin).get('/api/v1/admin/users').expect(200);
    // Contenu.
    expect(JSON.stringify([me.body, list.body])).not.toMatch(
      /argon2|passwordHash|mfaSecret|refreshHash/,
    );
  });
});

// Sessions.
describe('sessions', () => {
  // Rotation.
  it('fait tourner le jeton de renouvellement et ferme la session en cas de réutilisation', async () => {
    // Compte.
    const user = await h.user('JOURNALISTE');
    // Renouvellement.
    const refresh = (refreshToken: string) =>
      h.http.post('/api/v1/auth/refresh').send({ refreshToken });
    const second = await refresh(user.refreshToken).expect(200);
    // Réutilisation immédiate : appel simultané légitime, session conservée.
    const race = await refresh(user.refreshToken).expect(409);
    expect(race.body.code).toBe('RENOUVELLEMENT_SIMULTANE');
    // Réutilisation tardive : vol probable.
    await h.prisma.client.session.updateMany({
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });
    await refresh(user.refreshToken).expect(401);
    // Toute la session est fermée, y compris le jeton le plus récent.
    await refresh(second.body.refreshToken).expect(401);
    await h
      .as({ ...user, token: second.body.accessToken })
      .get('/api/v1/auth/me')
      .expect(401);
  });

  // Déconnexion immédiate.
  it('rend le jeton d’accès inutilisable dès la déconnexion', async () => {
    // Compte.
    const user = await h.user('JOURNALISTE');
    await h.as(user).post('/api/v1/auth/logout').expect(204);
    // Refus immédiat, sans attendre l'expiration du JWT.
    await h.as(user).get('/api/v1/auth/me').expect(401);
  });

  // Cloisonnement.
  it('interdit de fermer la session d’un autre', async () => {
    // Deux comptes.
    const [first, second] = [await h.user('JOURNALISTE'), await h.user('JOURNALISTE')];
    // Session du premier.
    const session = await h.prisma.client.session.findFirstOrThrow({
      where: { userId: first.id },
    });
    // Le second échoue.
    await h.as(second).delete(`/api/v1/auth/sessions/${session.id}`).expect(404);
    // Le titulaire réussit.
    await h.as(first).delete(`/api/v1/auth/sessions/${session.id}`).expect(204);
  });

  // Suspension.
  it('coupe l’accès immédiatement après suspension', async () => {
    // Les comptes de test.
    const [admin, user] = [await h.user('ADMIN'), await h.user('JOURNALISTE')];
    await h
      .as(admin)
      .patch(`/api/v1/admin/users/${user.id}`)
      .send({ status: 'SUSPENDU' })
      .expect(200);
    // Sinon, c’est refusé.
    await h.as(user).get('/api/v1/auth/me').expect(401);
    await h.http.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
  });
});

// Mots de passe.
describe('mots de passe', () => {
  // Changement.
  it('ferme les autres appareils et refuse les mots de passe prévisibles', async () => {
    // Deux appareils.
    const user = await h.user('JOURNALISTE');
    const other = (await h.login(user.username).expect(200)).body.accessToken;
    // Tentative.
    const change = (newPassword: string, currentPassword = PASSWORD) =>
      h.as(user).post('/api/v1/auth/password').send({ currentPassword, newPassword });
    // Trop court.
    await change('court').expect(400);
    // Prévisibles.
    await change('motdepasse123').expect(400);
    await change('aaaaaaaaaaaaaaa').expect(400);
    // Mauvais mot de passe actuel.
    await change('Nouvelle phrase secrète 77', 'faux').expect(400);
    // Réussite.
    await change('Nouvelle phrase secrète 77').expect(204);
    // Autre appareil déconnecté, appareil courant conservé.
    await h
      .as({ ...user, token: other })
      .get('/api/v1/auth/me')
      .expect(401);
    await h.as(user).get('/api/v1/auth/me').expect(200);
  });

  // Réinitialisation.
  it('réinitialise avec un lien à usage unique sans révéler l’existence du compte', async () => {
    // Compte.
    const { username } = await h.user('JOURNALISTE');
    // Demandes.
    const forgot = (email: string) =>
      h.http.post('/api/v1/auth/password/forgot').send({ email }).expect(202);
    const unknown = await forgot('personne@ortm.test');
    expect(h.mail.outbox).toHaveLength(0);
    const known = await forgot(`${username}@ortm.test`);
    // Réponses identiques.
    expect(known.body).toEqual(unknown.body);
    // Lien.
    const token = h.lastMailToken();
    const reset = () =>
      h.http
        .post('/api/v1/auth/password/reset')
        .send({ token, newPassword: 'Une autre phrase secrète 88' });
    // Première utilisation.
    await reset().expect(204);
    // Seconde utilisation refusée.
    await reset().expect(400);
    // Nouveau mot de passe actif, ancien refusé.
    await h.login(username, 'Une autre phrase secrète 88').expect(200);
    await h.login(username).expect(401);
  });

  // Mot de passe provisoire.
  it('bloque tout tant qu’un mot de passe provisoire n’est pas changé', async () => {
    // Compte.
    const admin = await h.user('ADMIN');
    await h.prisma.client.user.update({
      where: { id: admin.id },
      data: { mustChangePassword: true },
    });
    // Bloqué.
    const refused = await h.as(admin).get('/api/v1/admin/users').expect(403);
    expect(refused.body.code).toBe('MOT_DE_PASSE_A_CHANGER');
    // Profil et changement restent possibles.
    await h.as(admin).get('/api/v1/auth/me').expect(200);
    await h
      .as(admin)
      .post('/api/v1/auth/password')
      .send({ currentPassword: PASSWORD, newPassword: 'Encore une phrase longue 99' })
      .expect(204);
    await h.as(admin).get('/api/v1/admin/users').expect(200);
  });
});

// Active la MFA d'un compte et renvoie son secret.
async function enableMfa(user: TestUser): Promise<{ secret: string; codes: string[] }> {
  // Préparation.
  const { secret } = (await h.as(user).post('/api/v1/auth/mfa/setup').expect(200)).body;
  // Activation.
  const enabled = await h
    .as(user)
    .post('/api/v1/auth/mfa/enable')
    .send({ otp: await generate({ secret }) })
    .expect(200);
  // Le pas consommé est effacé pour permettre un nouveau code dans la même demi-minute.
  await h.prisma.client.user.update({ where: { id: user.id }, data: { mfaLastStep: null } });
  // Secret et codes de secours.
  return { secret, codes: enabled.body.recoveryCodes };
}

// Double authentification.
describe('double authentification', () => {
  // Cycle complet.
  it('exige un code, refuse sa réutilisation et accepte un code de secours une seule fois', async () => {
    // Compte protégé.
    const user = await h.user('ADMIN');
    const { secret, codes } = await enableMfa(user);
    // Sans code.
    const needed = await h.login(user.username).expect(401);
    expect(needed.body.code).toBe('MFA_REQUISE');
    // Mauvais mot de passe : ne révèle pas que la MFA est active.
    expect((await h.login(user.username, 'faux').expect(401)).body.code).toBe('IDENTIFIANTS');
    // Code valable.
    const otp = await generate({ secret });
    await h.login(user.username, PASSWORD, otp).expect(200);
    // Même code une seconde fois : refusé.
    await h.login(user.username, PASSWORD, otp).expect(401);
    // Code de secours, une fois.
    await h.login(user.username, PASSWORD, codes[0]).expect(200);
    await h.login(user.username, PASSWORD, codes[0]).expect(401);
  });

  // Secret chiffré.
  it('chiffre le secret en base', async () => {
    // Compte protégé.
    const user = await h.user('ADMIN');
    const { secret } = await enableMfa(user);
    // Valeur enregistrée.
    const row = await h.prisma.client.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.mfaSecret).toMatch(/^v1\./);
    expect(row.mfaSecret).not.toContain(secret);
  });

  // Obligation pour les administrateurs.
  it('impose la MFA aux administrateurs quand MFA_REQUIRED est actif', async () => {
    // Application configurée comme en production.
    const strict = await Harness.start({ MFA_REQUIRED: 'true' });
    try {
      // Les comptes de test.
      const admin = await strict.user('ADMIN');
      const writer = await strict.user('JOURNALISTE');
      // Administrateur bloqué.
      const refused = await strict.as(admin).get('/api/v1/admin/users').expect(403);
      expect(refused.body.code).toBe('MFA_A_ACTIVER');
      // Journaliste non concerné.
      await strict.as(writer).get('/api/v1/admin/articles').expect(200);
      // Activation.
      const { secret } = (await strict.as(admin).post('/api/v1/auth/mfa/setup').expect(200)).body;
      await strict
        .as(admin)
        .post('/api/v1/auth/mfa/enable')
        .send({ otp: await generate({ secret }) })
        .expect(200);
      // Accès rétabli.
      await strict.as(admin).get('/api/v1/admin/users').expect(200);
    } finally {
      // Arrêt.
      await strict.stop();
    }
  });
});

// Élévation de privilèges.
describe('élévation de privilèges impossible', () => {
  // Les comptes de test.
  let root: TestUser, admin: TestUser;
  // Données.
  beforeEach(async () => {
    // Super-Admin et administrateur.
    root = await h.user('SUPER_ADMIN');
    admin = await h.user('ADMIN');
  });
  // Corps de création.
  const account = (role: string) => ({
    email: `nouveau-${role.toLowerCase().replace('_', '-')}@ortm.test`,
    username: `nouveau.${role.toLowerCase().replace('_', '-')}`,
    displayName: 'Nouveau',
    role,
  });

  // Invitation.
  it('crée un compte par invitation, sans mot de passe en circulation', async () => {
    // Création.
    const created = await h
      .as(admin)
      .post('/api/v1/admin/users')
      .send(account('JOURNALISTE'))
      .expect(201);
    expect(created.body.status).toBe('INVITE');
    // Activation.
    await h.http
      .post('/api/v1/auth/password/reset')
      .send({ token: h.lastMailToken(), newPassword: 'Ma première phrase secrète' })
      .expect(204);
    await h.login(created.body.username, 'Ma première phrase secrète').expect(200);
  });

  // Rôles réservés.
  it('empêche un Admin de créer un Admin ou un Super-Admin', async () => {
    // Même rang.
    await h.as(admin).post('/api/v1/admin/users').send(account('ADMIN')).expect(403);
    // Rôle réservé, y compris pour le Super-Admin lui-même.
    await h.as(admin).post('/api/v1/admin/users').send(account('SUPER_ADMIN')).expect(403);
    await h.as(root).post('/api/v1/admin/users').send(account('SUPER_ADMIN')).expect(403);
    // Le Super-Admin crée un Admin.
    await h.as(root).post('/api/v1/admin/users').send(account('ADMIN')).expect(201);
  });

  // Auto-promotion.
  it('empêche de modifier son propre compte ou un compte de rang supérieur', async () => {
    // Soi-même.
    await h.as(admin).patch(`/api/v1/admin/users/${admin.id}`).send({ role: 'ADMIN' }).expect(403);
    // Super-Admin.
    await h
      .as(admin)
      .patch(`/api/v1/admin/users/${root.id}`)
      .send({ status: 'SUSPENDU' })
      .expect(403);
    await h.as(admin).delete(`/api/v1/admin/users/${root.id}`).expect(403);
  });

  // Attribution.
  it('empêche d’accorder une permission que l’on ne détient pas', async () => {
    // Cible.
    const target = await h.user('JOURNALISTE');
    const grant = (permission: string) =>
      h
        .as(admin)
        .put(`/api/v1/admin/users/${target.id}/permissions`)
        .send({ grants: [{ permission }] });
    // Permission réservée.
    expect((await grant('role:manage').expect(403)).body.code).toBe('ELEVATION_INTERDITE');
    // Permission inconnue.
    await grant('code:modifier').expect(400);
    // Permission détenue.
    await grant('live:create').expect(200);
    // Effet immédiat, sans reconnexion.
    await h.as(target).get('/api/v1/admin/lives').expect(200);
  });

  // Expiration.
  it('retire automatiquement une permission temporaire échue', async () => {
    // Cible avec permission.
    const target = await h.user('PERSONNEL', ['audit:read']);
    await h.as(target).get('/api/v1/admin/audit-logs').expect(200);
    // Échéance dépassée.
    await h.prisma.client.userPermission.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await h.as(target).get('/api/v1/admin/audit-logs').expect(403);
  });

  // Rôles.
  it('réserve la modification des rôles au Super-Admin et protège son propre rôle', async () => {
    // Administrateur.
    const put = (user: TestUser, role: string, permissions: string[]) =>
      h.as(user).put(`/api/v1/admin/roles/${role}/permissions`).send({ permissions });
    await put(admin, 'JOURNALISTE', ['article:create']).expect(403);
    // Le rôle Super-Admin est intouchable.
    await put(root, 'SUPER_ADMIN', []).expect(403);
    // La gestion des rôles ne se délègue pas.
    await put(root, 'ADMIN', ['role:manage']).expect(403);
  });

  // Unicité.
  it('garantit en base un seul Super-Admin', async () => {
    // Second titulaire.
    await expect(
      h.prisma.client.user.update({ where: { id: admin.id }, data: { superAdminSlot: true } }),
    ).rejects.toThrow(/nique/);
    // Valeur « false » interdite : elle contournerait l'unicité.
    await expect(
      h.prisma.client.user.update({ where: { id: admin.id }, data: { superAdminSlot: false } }),
    ).rejects.toThrow(/users_super_admin_slot_check/);
  });

  // Transfert.
  it('transfère le rôle Super-Admin avec mot de passe, code et destinataire protégé', async () => {
    // Le titulaire active la MFA.
    const { secret } = await enableMfa(root);
    const transfer = async (password = PASSWORD) =>
      h
        .as(root)
        .post('/api/v1/admin/super-admin/transfer')
        .send({ targetUserId: admin.id, password, otp: await generate({ secret }) });
    // Efface le pas consommé entre deux essais.
    const again = () =>
      h.prisma.client.user.update({ where: { id: root.id }, data: { mfaLastStep: null } });
    // Mauvais mot de passe.
    expect((await transfer('faux')).status).toBe(401);
    await again();
    // Destinataire sans MFA.
    expect((await transfer()).body.code).toBe('DESTINATAIRE_NON_CONFORME');
    await again();
    // Destinataire protégé.
    await enableMfa(admin);
    expect((await transfer()).status).toBe(204);
    // Rôles permutés.
    const users = await h.prisma.client.user.findMany({
      where: { id: { in: [root.id, admin.id] } },
      include: { role: true },
    });
    expect(users.find((u) => u.id === admin.id)?.role.code).toBe('SUPER_ADMIN');
    expect(users.find((u) => u.id === root.id)?.role.code).toBe('ADMIN');
    // Les deux doivent se reconnecter.
    await h.as(root).get('/api/v1/auth/me').expect(401);
    await h.as(admin).get('/api/v1/auth/me').expect(401);
  });
});

// Protections HTTP.
describe('protections HTTP', () => {
  // CORS.
  it('n’autorise que les origines exactes', async () => {
    // Origine autorisée.
    const ok = await h.http.get('/api/v1/regions').set('origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    // Origines refusées, dont une imitation.
    for (const origin of ['https://evil.example', 'http://localhost:3000.evil.example', 'null']) {
      // On fait l’appel.
      const refused = await h.http.get('/api/v1/regions').set('origin', origin);
      expect(refused.headers['access-control-allow-origin']).toBeUndefined();
    }
    // Aucun cookie.
    expect(ok.headers['set-cookie']).toBeUndefined();
  });

  // Erreurs normalisées.
  it('renvoie des erreurs problem+json sans détail interne', async () => {
    // Corps illisible.
    const broken = await h.http
      .post('/api/v1/auth/login')
      .set('content-type', 'application/json')
      .send('{"identifier":')
      .expect(400);
    expect(broken.headers['content-type']).toContain('application/problem+json');
    expect(broken.body.requestId).toBe(broken.headers['x-request-id']);
    // Route inconnue.
    expect((await h.http.get('/api/v1/inconnu').expect(404)).body.code).toBe('INTROUVABLE');
    // Erreurs par champ.
    const invalid = await h.http.post('/api/v1/auth/login').send({}).expect(400);
    expect(invalid.body.errors.map((e: { field: string }) => e.field)).toContain('identifier');
    // Aucune pile d'exécution.
    expect(JSON.stringify([broken.body, invalid.body])).not.toMatch(/node_modules|at .*\.ts/);
  });

  // Taille.
  it('refuse un corps démesuré', async () => {
    // Deux mégaoctets.
    await h.http
      .post('/api/v1/auth/login')
      .send({ identifier: 'x'.repeat(2_000_000), password: 'x' })
      .expect(413);
  });

  // Débit.
  it('limite les tentatives de connexion par adresse', async () => {
    // Application avec limitation.
    const limited = await Harness.start({ RATE_LIMIT_ENABLED: 'true' });
    try {
      // Statuts obtenus.
      const statuses: number[] = [];
      // Douze tentatives.
      for (let i = 0; i < 12; i += 1)
        statuses.push((await limited.login('inconnu-total', 'x')).status);
      // Dix refus normaux puis limitation.
      expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
      expect(statuses.slice(10)).toEqual([429, 429]);
      // Un en-tête falsifié sans secret ne permet pas de contourner la limite.
      const spoofed = await limited.http
        .post('/api/v1/auth/login')
        .set('x-client-ip', '203.0.113.9')
        .set('x-bff-key', 'devine')
        .set('x-forwarded-for', '203.0.113.10')
        .send({ identifier: 'inconnu-total', password: 'x' });
      expect(spoofed.status).toBe(429);
    } finally {
      // Arrêt.
      await limited.stop();
    }
  });

  // Débit des lectures : les visiteurs, et le serveur du site qui remplit son cache.
  it('donne au serveur du site sa propre limite et compte chaque visiteur à part', async () => {
    // Secret partagé avec les fronts.
    const secret = 'secret-partage-des-tests-de-debit';
    // Plafonds bas, pour ne pas envoyer des centaines de requêtes.
    const limited = await Harness.start({
      RATE_LIMIT_ENABLED: 'true',
      RATE_LIMIT_PER_MINUTE: '3',
      RATE_LIMIT_SERVER_PER_MINUTE: '6',
      BFF_SHARED_SECRET: secret,
    });
    try {
      // Envoie plusieurs lectures de la même route avec les mêmes en-têtes, et rend les statuts.
      const read = async (count: number, headers: Record<string, string> = {}) => {
        const statuses: number[] = [];
        for (let i = 0; i < count; i += 1)
          statuses.push((await limited.http.get('/api/v1/categories').set(headers)).status);
        return statuses;
      };
      // Une adresse sans secret : trois lectures, puis refus.
      expect(await read(4)).toEqual([200, 200, 200, 429]);
      // Le serveur du site, depuis la même adresse, a son propre compteur et un plafond plus haut.
      expect(await read(7, { 'x-bff-key': secret })).toEqual([200, 200, 200, 200, 200, 200, 429]);
      // Pour une recherche, le site transmet l'adresse du visiteur : il est compté pour lui seul.
      const visitor = { 'x-bff-key': secret, 'x-client-ip': '203.0.113.20' };
      expect(await read(4, visitor)).toEqual([200, 200, 200, 429]);
      // Un autre visiteur n'est pas gêné.
      expect(await read(1, { 'x-bff-key': secret, 'x-client-ip': '203.0.113.21' })).toEqual([200]);
      // Un faux secret ne donne pas le plafond du serveur : on retombe sur l'adresse directe,
      // déjà bloquée.
      expect(await read(1, { 'x-bff-key': 'devine' })).toEqual([429]);
    } finally {
      // Arrêt.
      await limited.stop();
    }
  });
});
