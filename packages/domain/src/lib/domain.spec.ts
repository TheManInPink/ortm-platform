// Tests unitaires des règles métier pures (sans base de données ni réseau).

// Fonctions testées : cycle éditorial.
import {
  allowedArticleActions,
  availableActions,
  canEditArticle,
  canTransition,
  EDITORIAL_ACTIONS,
  EDITORIAL_STATUSES,
  isPublic,
} from './editorial.js';
// Fonctions testées : directs.
import {
  canLiveTransition,
  isNearArchiveLimit,
  LIVE_STATUSES,
  LIVE_TRANSITIONS,
  REPLAY_STATUSES,
} from './live.js';
// Fonctions testées : autorisations.
import { canManageRank, forbiddenGrants, ROLES, type Actor } from './permissions.js';
// Fonctions testées : validation.
import {
  adminCommuniqueQuerySchema,
  adminDocumentQuerySchema,
  articleTransitionSchema,
  loginSchema,
  paginationSchema,
  redirectSchema,
  settingsUpdateSchema,
  siteRevalidationSchema,
} from './schemas.js';
// Fonctions testées : adresses du site.
import { isSitePath, sitePageKind } from './site.js';
// Fonctions testées : texte.
import { editorialDay, formatPublicationDate, parseYouTubeId, slugify } from './text.js';

// Construit un acteur fictif à partir d'un code de rôle.
function actorOf(code: Actor['role']): Actor {
  // Recherche la définition du rôle.
  const role = ROLES.find((item) => item.code === code);
  // Garde-fou de test.
  if (!role) throw new Error(code);
  // Acteur minimal.
  return {
    id: code,
    role: code,
    rank: role.rank,
    permissions: new Set(role.permissions),
  };
}

// Cycle éditorial.
describe('cycle éditorial', () => {
  // Le chemin nominal doit être ouvert.
  it('autorise brouillon → relecture → approuvé → publié → archivé', () => {
    // On soumet.
    expect(canTransition('BROUILLON', 'SOUMETTRE')).toBe(true);
    // Approbation.
    expect(canTransition('EN_RELECTURE', 'APPROUVER')).toBe(true);
    // On publie.
    expect(canTransition('APPROUVE', 'PUBLIER')).toBe(true);
    // Archivage.
    expect(canTransition('PUBLIE', 'ARCHIVER')).toBe(true);
  });

  // La relecture ne peut pas être contournée.
  it('refuse de publier un contenu qui n’est pas approuvé', () => {
    // Aucun de ces statuts ne mène directement à la publication.
    for (const status of ['BROUILLON', 'EN_RELECTURE', 'A_CORRIGER', 'ARCHIVE'] as const) {
      // On vérifie.
      expect(canTransition(status, 'PUBLIER')).toBe(false);
    }
  });

  // Le contenu publié ne peut pas être modifié sans repasser par la relecture.
  it('ne propose que dépublier et archiver sur un article publié', () => {
    // Liste exacte attendue.
    expect(availableActions('PUBLIE')).toEqual(['DEPUBLIER', 'ARCHIVER']);
  });

  // Robustesse : toutes les combinaisons renvoient un booléen.
  it('définit un résultat pour chaque couple statut/action', () => {
    // Produit cartésien.
    for (const status of EDITORIAL_STATUSES)
      for (const action of EDITORIAL_ACTIONS)
        // Contrôle du résultat.
        expect(typeof canTransition(status, action)).toBe('boolean');
  });

  // Règle de visibilité publique.
  it('n’expose un article que publié, échu et non supprimé', () => {
    // Instant de référence.
    const now = new Date('2026-12-01T12:00:00Z');
    // Instant passé.
    const past = new Date('2026-12-01T11:59:59Z');
    // Instant futur.
    const future = new Date('2026-12-01T12:00:01Z');
    // Cas visible.
    expect(isPublic({ status: 'PUBLIE', publishedAt: past, deletedAt: null }, now)).toBe(true);
    // Date future : invisible.
    expect(isPublic({ status: 'PUBLIE', publishedAt: future, deletedAt: null }, now)).toBe(false);
    // Supprimé : invisible.
    expect(isPublic({ status: 'PUBLIE', publishedAt: past, deletedAt: past }, now)).toBe(false);
    // Archivé : invisible.
    expect(isPublic({ status: 'ARCHIVE', publishedAt: past, deletedAt: null }, now)).toBe(false);
    // Sans date : invisible.
    expect(isPublic({ status: 'PUBLIE', publishedAt: null, deletedAt: null }, now)).toBe(false);
  });

  // Qui peut modifier le texte.
  it('laisse l’auteur modifier son brouillon, et l’éditeur aussi pendant la relecture', () => {
    // Un journaliste (son id est « JOURNALISTE ») et un éditeur.
    const journaliste = actorOf('JOURNALISTE');
    const editeur = actorOf('EDITEUR');
    // Son propre brouillon : oui.
    expect(canEditArticle(journaliste, { authorId: 'JOURNALISTE', status: 'BROUILLON' })).toBe(
      true,
    );
    // Son article en relecture : non, il attend la décision.
    expect(canEditArticle(journaliste, { authorId: 'JOURNALISTE', status: 'EN_RELECTURE' })).toBe(
      false,
    );
    // Le brouillon d'un autre : non.
    expect(canEditArticle(journaliste, { authorId: 'autre', status: 'BROUILLON' })).toBe(false);
    // L'éditeur corrige l'article d'un autre pendant la relecture.
    expect(canEditArticle(editeur, { authorId: 'autre', status: 'EN_RELECTURE' })).toBe(true);
    // Mais pas un article publié : il faut d'abord le dépublier.
    expect(canEditArticle(editeur, { authorId: 'autre', status: 'PUBLIE' })).toBe(false);
  });

  // Boutons du back-office.
  it('ne propose que les actions permises au rôle', () => {
    // Le journaliste soumet son brouillon et ne peut rien faire d'autre.
    expect(
      allowedArticleActions(actorOf('JOURNALISTE'), {
        authorId: 'JOURNALISTE',
        status: 'BROUILLON',
      }),
    ).toEqual(['SOUMETTRE']);
    // Il ne soumet pas le brouillon d'un autre.
    expect(
      allowedArticleActions(actorOf('JOURNALISTE'), { authorId: 'autre', status: 'BROUILLON' }),
    ).toEqual([]);
    // L'éditeur relit, mais ne publie pas (pas de permission article:publish).
    expect(
      allowedArticleActions(actorOf('EDITEUR'), { authorId: 'autre', status: 'EN_RELECTURE' }),
    ).toEqual(['APPROUVER', 'DEMANDER_CORRECTION']);
    // L'administrateur publie, planifie, renvoie en correction ou archive un article approuvé.
    expect(
      allowedArticleActions(actorOf('ADMIN'), { authorId: 'autre', status: 'APPROUVE' }),
    ).toEqual(['DEMANDER_CORRECTION', 'PUBLIER', 'PLANIFIER', 'ARCHIVER']);
  });
});

// Directs.
describe('cycle des directs', () => {
  // Exigence « le direct doit obligatoirement se retrouver sur le site ».
  it('un direct commencé ne peut que se terminer, et figure alors dans les replays', () => {
    // Une seule issue possible.
    expect(LIVE_TRANSITIONS.EN_DIRECT).toEqual(['TERMINE']);
    // Dès la fin, il appartient à la liste des replays.
    expect(REPLAY_STATUSES).toContain('TERMINE');
    // Il ne peut pas être annulé après coup.
    expect(canLiveTransition('EN_DIRECT', 'ANNULE')).toBe(false);
  });

  // Intégrité de la table.
  it('ne référence que des statuts connus', () => {
    // Parcourt toutes les destinations.
    for (const targets of Object.values(LIVE_TRANSITIONS))
      for (const target of targets)
        // Contrôle du résultat.
        expect(LIVE_STATUSES).toContain(target);
  });

  // Alerte avant la limite de 12 heures de YouTube.
  it('alerte avant la limite d’archivage', () => {
    // Début du direct.
    const start = new Date('2026-12-01T00:00:00Z');
    // Onze heures : pas d'alerte.
    expect(isNearArchiveLimit(start, new Date('2026-12-01T11:00:00Z'))).toBe(false);
    // Onze heures trente : alerte.
    expect(isNearArchiveLimit(start, new Date('2026-12-01T11:30:00Z'))).toBe(true);
  });
});

// Autorisations.
describe('rôles et permissions', () => {
  // Pas d'élévation de privilèges.
  it('interdit d’accorder une permission que l’on ne détient pas', () => {
    // Un administrateur ne peut pas donner la gestion des rôles.
    expect(forbiddenGrants(actorOf('ADMIN'), ['role:manage', 'article:create'])).toEqual([
      'role:manage',
    ]);
  });

  // Hiérarchie stricte.
  it('interdit de gérer un compte de rang égal ou supérieur', () => {
    // Administrateur.
    const admin = actorOf('ADMIN');
    // Journaliste : permis.
    expect(canManageRank(admin, 30)).toBe(true);
    // Autre administrateur : refusé.
    expect(canManageRank(admin, 80)).toBe(false);
    // Super-Admin : refusé.
    expect(canManageRank(admin, 100)).toBe(false);
  });

  // Refus par défaut.
  it('ne donne aucun droit par défaut aux autres personnels', () => {
    // Ensemble vide.
    expect(actorOf('PERSONNEL').permissions.size).toBe(0);
  });

  // Le Super-Admin ne s'attribue pas par formulaire.
  it('rend le rôle Super-Admin non attribuable', () => {
    // Seul rôle non attribuable.
    expect(ROLES.filter((role) => !role.assignable).map((role) => role.code)).toEqual([
      'SUPER_ADMIN',
    ]);
  });

  // Un journaliste ne publie pas.
  it('ne permet pas à un journaliste de relire ou publier', () => {
    // Permissions du journaliste.
    const { permissions } = actorOf('JOURNALISTE');
    // Pas de relecture.
    expect(permissions.has('article:review')).toBe(false);
    // Pas de publication.
    expect(permissions.has('article:publish')).toBe(false);
  });
});

// Validation des entrées.
describe('schémas Zod', () => {
  // On normalise l'identifiant de connexion.
  it('normalise l’identifiant de connexion', () => {
    // Majuscules et espaces supprimés.
    expect(loginSchema.parse({ identifier: '  Awa@ORTM.ml ', password: 'x' }).identifier).toBe(
      'awa@ortm.ml',
    );
  });

  // Bornes de pagination.
  it('borne la pagination', () => {
    // Taille excessive refusée.
    expect(paginationSchema.safeParse({ pageSize: 5000 }).success).toBe(false);
    // Valeurs par défaut.
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 12 });
  });

  // Commentaire obligatoire.
  it('exige un commentaire pour un renvoi en correction', () => {
    // Commentaire absent.
    expect(
      articleTransitionSchema.safeParse({ action: 'DEMANDER_CORRECTION', version: 1 }).success,
    ).toBe(false);
    // Commentaire présent.
    expect(
      articleTransitionSchema.safeParse({
        action: 'DEMANDER_CORRECTION',
        version: 1,
        comment: 'Sourcer le chiffre',
      }).success,
    ).toBe(true);
  });

  // Fuseau obligatoire.
  it('exige un fuseau horaire pour planifier', () => {
    // Date sans fuseau refusée.
    expect(
      articleTransitionSchema.safeParse({
        action: 'PLANIFIER',
        version: 1,
        scheduledAt: '2026-12-01T10:00:00',
      }).success,
    ).toBe(false);
  });

  // Redirection ouverte impossible.
  it('refuse une redirection vers un site externe', () => {
    // Forme « //domaine » interprétée comme externe par les navigateurs.
    for (const toPath of ['//evil.example', 'https://evil.example', '/\\evil.example'])
      // On vérifie.
      expect(redirectSchema.safeParse({ fromPath: '/a', toPath }).success).toBe(false);
  });

  // Une page du nouveau site passe avant toute redirection : inutile d'en enregistrer une.
  it('refuse de rediriger une adresse du nouveau site', () => {
    // Accueil, page d'article, page de la Direction (avec des paramètres) : refusés.
    for (const fromPath of ['/', '/articles/budget', '/direction?type=tarifs'])
      expect(redirectSchema.safeParse({ fromPath, toPath: '/a' }).success).toBe(false);
    // Une ancienne adresse de l'ancien site passe, même si elle ressemble à une page.
    expect(
      redirectSchema.safeParse({ fromPath: '/index.php?option=com_content', toPath: '/' }).success,
    ).toBe(true);
    expect(redirectSchema.safeParse({ fromPath: '/articles-2019', toPath: '/' }).success).toBe(
      true,
    );
  });

  // Les recherches du back-office ajoutent le statut aux filtres publics.
  it('filtre les listes du back-office par statut', () => {
    // Communiqués : statut et date ensemble.
    expect(adminCommuniqueQuerySchema.parse({ status: 'BROUILLON', year: '2026' })).toMatchObject({
      status: 'BROUILLON',
      year: 2026,
    });
    // Documents : statut inconnu refusé.
    expect(adminDocumentQuerySchema.safeParse({ status: 'EN_RELECTURE' }).success).toBe(false);
  });

  // Clés fermées.
  it('refuse un paramètre inconnu', () => {
    // Clé non prévue.
    expect(settingsUpdateSchema.safeParse({ 'source.code': 'x' }).success).toBe(false);
  });

  // Rafraîchissement du site : seuls les contenus connus passent.
  it('n’accepte qu’une liste de contenus connus pour rafraîchir le site', () => {
    // Demande normale, envoyée par l'API après une publication.
    expect(siteRevalidationSchema.parse({ contents: ['articles'] })).toEqual({
      contents: ['articles'],
    });
    // Contenus de l'audiovisuel (journaux, émissions, chaînes) et des directs.
    expect(siteRevalidationSchema.parse({ contents: ['audiovisuel', 'directs'] }).contents).toEqual(
      ['audiovisuel', 'directs'],
    );
    // Documents de la Direction.
    expect(siteRevalidationSchema.parse({ contents: ['direction'] }).contents).toEqual([
      'direction',
    ]);
    // Liste vide, contenu inconnu ou champ en trop : refusés.
    expect(siteRevalidationSchema.safeParse({ contents: [] }).success).toBe(false);
    expect(siteRevalidationSchema.safeParse({ contents: ['tout'] }).success).toBe(false);
    expect(siteRevalidationSchema.safeParse({ contents: ['articles'], path: '/' }).success).toBe(
      false,
    );
  });
});

// Adresses du site public.
describe('adresses du site', () => {
  // Pages du nouveau site.
  it('reconnaît les pages du nouveau site, sans tenir compte des paramètres', () => {
    // Accueil, page, sous-page, page avec paramètres ou ancre.
    for (const path of [
      '/',
      '/direction',
      '/direction/tarifs',
      '/communiques?annee=2026',
      '/sport#x',
    ])
      expect(isSitePath(path)).toBe(true);
  });

  // Anciennes adresses.
  it('laisse passer les adresses qui ne sont pas des pages du site', () => {
    // Un début commun ne suffit pas : il faut le chemin entier ou un « / » après.
    for (const path of ['/index.php', '/directions', '/articles.html', '/rubrique/sport'])
      expect(isSitePath(path)).toBe(false);
  });
});

// Texte et dates.
describe('texte et dates', () => {
  // Accents, ligatures et lettres bambara.
  it('produit des identifiants d’URL lisibles', () => {
    // Français.
    expect(slugify('Ségou : la fête du cœur !')).toBe('segou-la-fete-du-coeur');
    // Bambara.
    expect(slugify('Farikolo Ɲɛnajɛ')).toBe('farikolo-nyenaje');
  });

  // Format JJ MM, AAAA.
  it('formate la date de publication', () => {
    // Midi UTC = midi à Bamako.
    expect(formatPublicationDate(new Date('2026-12-01T12:00:00Z'))).toBe('01 décembre, 2026');
  });

  // Jour éditorial.
  it('calcule le jour dans le fuseau de Bamako', () => {
    // Bamako est à UTC+0 toute l'année.
    expect(editorialDay(new Date('2026-12-01T23:59:59Z'))).toBe('2026-12-01');
  });

  // On extrait l'identifiant YouTube.
  it('reconnaît les URL YouTube et rejette les autres', () => {
    // Formes valides.
    for (const url of [
      'dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?t=10',
      'https://www.youtube.com/live/dQw4w9WgXcQ',
    ])
      // On vérifie.
      expect(parseYouTubeId(url)).toBe('dQw4w9WgXcQ');
    // Domaine imitant YouTube.
    expect(parseYouTubeId('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
  });
});

// Types de pages, pour les mesures de vitesse.
describe('sitePageKind', () => {
  // Chaque adresse et son type.
  it.each([
    ['/', 'accueil'],
    ['/articles', 'articles'],
    ['/articles/un-titre', 'article'],
    ['/categories/sport', 'categorie'],
    ['/directs/journal-de-20-h/', 'direct'],
    ['/direction/tarifs', 'direction'],
    ['/ancienne-page.php', 'autre'],
    // Nom d'une propriété interne de JavaScript.
    ['/constructor', 'autre'],
  ])('%s → %s', (path, kind) => {
    expect(sitePageKind(path)).toBe(kind);
  });
});
