# Rapport technique — back-end ORTM

Ce rapport explique **ce qui a été fait, pourquoi, comment, et au détriment de quelles alternatives**.

## 1. Versions retenues

Règle suivie : dernière version **stable** qui ne crée **aucun conflit** avec les autres. Les versions ont
été relevées dans le registre npm le 1er décembre 2026.

| Outil      | Retenu     | « latest »  | Pourquoi ne pas prendre « latest »                                                                       |
| ---------- | ---------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| Node.js    | 26 LTS     | 26          | —                                                                                                        |
| Nx         | 24.1.0     | 24.1.0      | —                                                                                                        |
| NestJS     | 12.6       | 12.6        | —                                                                                                        |
| TypeScript | **6.0.3**  | 7.0.2       | Nx 24, `@nestjs/graphql`, `@nestjs/swagger` et `typescript-eslint` exigent `< 6.1`                       |
| Prisma     | **7.10.1** | 8.0.0-rc.36 | L'étiquette « latest » de la CLI désigne une _release candidate_ ; client et CLI doivent être identiques |
| graphql    | **16.15**  | 17.1        | Version la plus largement prise en charge par l'outillage                                                |
| pnpm       | **10.33**  | 12.25       | Version installée et celle du gabarit officiel Nx 24                                                     |
| Vitest     | 5.0        | 5.1         | Version fixée par le générateur Nx ; mise à jour mineure possible                                        |
| Zod        | 4          | 4           | —                                                                                                        |
| PostgreSQL | 18         | 18          | —                                                                                                        |

Le client et la CLI Prisma sont **figés** sans `^` : une mise à jour est une décision, pas un hasard.

`nestjs-zod` a été écarté : sa version 5.6 ne déclare pas NestJS 12. Il n'est plus nécessaire, NestJS 12
validant directement les schémas Zod.

## 2. Architecture

```text
Navigateur ──► Next.js (phase 2, BFF, cookies HttpOnly) ──► API NestJS ──► PostgreSQL (réseau privé)
Mobile     ───────────── jeton porteur ───────────────────►     │
                                                                ├──► Stockage S3
                                                                ├──► SMTP
                                                                └──► YouTube Data API
```

**Monolithe modulaire** plutôt que microservices : une équipe réduite, une seule base, des transactions
simples. Chaque module (`articles`, `lives`, `institution`…) possède son service et ses routes, et pourra être
extrait plus tard.

| Projet Nx            | Rôle                                   | Peut dépendre de       |
| -------------------- | -------------------------------------- | ---------------------- |
| `packages/domain`    | Règles pures, permissions, schémas Zod | rien                   |
| `packages/database`  | Schéma, migrations, client Prisma      | `domain`               |
| `apps/api`           | REST, GraphQL, tâches                  | `domain`, `database`   |
| `apps/web` (phase 2) | Site et back-office                    | `domain` **seulement** |

Ces frontières sont **vérifiées par ESLint** (`@nx/enforce-module-boundaries`) : le site ne pourra jamais
importer l'accès à la base de données.

**Webpack retiré** : proposé par le générateur Nx, il n'apporte rien à un serveur Node.js en modules ES. La
compilation se fait avec `tsc`, donc le code exécuté correspond ligne à ligne au code écrit.

## 3. Base de données

Schéma commenté : `packages/database/prisma/schema.prisma`. Choix principaux :

| Choix                           | Pourquoi                                                            |
| ------------------------------- | ------------------------------------------------------------------- |
| UUID v7                         | Non devinables, mais triés par date : index efficaces               |
| `timestamptz` en UTC            | Aucune ambiguïté ; l'affichage local revient à l'interface          |
| Contraintes SQL en plus du code | La base refuse un état incohérent même en cas de bug                |
| `super_admin_slot` unique       | Vaut `TRUE` ou `NULL` : PostgreSQL garantit **un seul** Super-Admin |
| Déclencheur sur `audit_logs`    | Journal en ajout seulement : il sert de preuve                      |
| Déclencheur sur `live_events`   | Un direct diffusé **ne peut pas être supprimé**                     |
| Recherche plein texte native    | Français, sans accents obligatoires ; évite Elasticsearch           |
| Suppression logique             | Historique et signatures conservés                                  |

La CI compare les migrations au schéma et échoue en cas de dérive.

## 4. Sécurité

### 4.1 Refus par défaut

Un garde global refuse toute route qui ne déclare pas sa politique (`@Public`, `@Authenticated`,
`@RequirePermissions`). Un test parcourt **toutes** les routes d'OpenAPI et échoue si l'une d'elles devient
publique sans figurer dans une liste explicite.

### 4.2 Contrôle au niveau de la ressource

- Un journaliste ne voit pas l'article d'un autre : réponse **404**, pour ne pas en révéler l'existence.
- Un opérateur habilité ne gère que **ses** directs.
- Les champs `authorId`, `status`, `publishedAt` envoyés par un client sont ignorés.

### 4.3 Élévation de privilèges

On ne gère que des comptes de rang strictement inférieur ; on n'accorde que des permissions que l'on détient ;
le rôle Super-Admin n'est attribuable par aucun formulaire. Son transfert exige mot de passe, code à usage unique
et un destinataire protégé par double authentification ; il ferme les sessions des deux comptes.

### 4.4 Sessions

| Mécanisme                       | Détail                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- |
| Jeton d'accès JWT, 15 min       | Ne contient **aucun droit** : ils sont relus en base à chaque requête            |
| Jeton de renouvellement         | Aléatoire, à usage unique, seule son empreinte est conservée                     |
| Réutilisation d'un ancien jeton | Session fermée (vol probable), avec 10 s de tolérance pour les appels simultanés |
| Suspension, déconnexion         | Effet **immédiat**                                                               |
| Cookies                         | Aucun sur l'API : pas de CSRF possible à ce niveau                               |

_Coût assumé_ : une requête SQL par appel authentifié, en échange d'une révocation immédiate.

### 4.5 Autres protections

Argon2id ; blocage 15 min après 5 échecs ; message unique contre l'énumération ; MFA TOTP avec secret chiffré
(AES-256-GCM), code non rejouable et codes de secours ; limitation de débit ; CORS par origine exacte ; HTML
assaini par liste blanche ; type réel des fichiers vérifié (SVG refusé) ; GraphQL borné en profondeur, champs et
jetons ; erreurs RFC 9457 sans détail interne ; journaux sans jeton, corps ni paramètre d'URL.

**La production refuse de démarrer** avec un réglage dangereux (MFA désactivée, origine HTTP, disque local, direct
simulé…).

## 5. Règles éditoriales

Machine à états pure dans `packages/domain/src/lib/editorial.ts`, testée sans base de données. Points notables :

- **Quatre yeux** : on n'approuve pas son propre article (réglable).
- **Verrouillage optimiste** : deux modifications concurrentes → 409, jamais d'écrasement silencieux.
- **Idempotence** : `Idempotency-Key` évite les doublons sur réseau lent.
- **Planification** : un seul `UPDATE` conditionnel ; deux instances simultanées ne publient qu'une fois.
- **Auteur conservé** lors d'une correction ; chaque version garde son correcteur.

## 6. Directs et replay obligatoire

Le direct et son replay sont **le même enregistrement, à la même adresse**. Quatre garanties :

1. La machine à états ne permet qu'une sortie de `EN_DIRECT` : `TERMINE`.
2. Dès `TERMINE`, la vidéo figure dans `/replays` avec la mention « en cours de préparation ».
3. Chaque minute, un rapprochement compare l'état à YouTube : il rattrape un direct démarré ou arrêté depuis
   YouTube Studio et constate la disponibilité du replay.
4. La base interdit la suppression d'un direct diffusé ; si YouTube perd la vidéo, la page reste avec un message
   et une alerte est visible en régie.

La clé de diffusion n'est **jamais enregistrée** : elle est lue chez YouTube à la demande, et chaque consultation
est auditée.

_Limite_ : la plateforme ne peut pas empêcher une suppression faite dans YouTube Studio. Conserver une copie
indépendante des enregistrements reste recommandé.

**Non vérifié à ce jour** : l'adaptateur YouTube est testé avec des réponses simulées. Un essai réel exige les
identifiants Google de l'ORTM.

## 7. Tests

| Niveau            | Nombre | Portée                                                    |
| ----------------- | ------ | --------------------------------------------------------- |
| Unitaires domaine | 23     | Cycles, permissions, validation, dates                    |
| Unitaires API     | 20     | Chiffrement, configuration, HTML, GraphQL, YouTube simulé |
| Bout en bout      | 72     | Application complète sur PostgreSQL réel                  |
| Postman           | 49     | Assertions, 35 requêtes, contre un serveur lancé          |

La base de test doit se terminer par `_test` : les tests refusent de vider toute autre base.

## 8. Déploiement

`render.yaml` décrit API et base ; `apps/api/Dockerfile` produit une image sans outils de développement, exécutée
par un compte non privilégié. La base n'a **aucune adresse publique** (`ipAllowList: []`). Une offre sans mise en
veille est nécessaire : une API endormie ne publie pas les articles planifiés et ne suit pas les directs (un
rattrapage a lieu au réveil).

**Non vérifié à ce jour** : construction de l'image Docker (Docker Desktop arrêté) et déploiement Render. L'artefact
de production équivalent (`pnpm deploy`) a été construit et démarré avec succès.

## 9. Convention de commentaires

Chaque déclaration, instruction et bloc est précédé d'un commentaire en français. Exceptions : accolades
fermantes, suites d'une instruction déjà commentée, `package.json` et autres JSON stricts (le format interdit les
commentaires), migration initiale générée par Prisma.

## 10. Problèmes rencontrés

| Symptôme                                          | Cause                                                 | Solution                                             |
| ------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Port 5432 occupé                                  | PostgreSQL déjà installé                              | Instance privée au projet sur 5433                   |
| GraphQL en erreur dans les tests seulement        | Vitest chargeait `graphql` en double                  | Alias vers le fichier utilisé par Node.js            |
| Tests très lents                                  | `TRUNCATE CASCADE` vidait les référentiels            | Suppressions ciblées                                 |
| Vulnérabilité « high » (`effect`, via Prisma CLI) | Dépendance indirecte                                  | `overrides` dans `pnpm-workspace.yaml`               |
| Avertissement de Prisma sur Node 26               | Script de préinstallation, `engines` étant compatible | Sans effet : migrations, génération et tests réussis |
