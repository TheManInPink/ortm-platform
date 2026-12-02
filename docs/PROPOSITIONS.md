# Propositions et décisions attendues

Le cahier des charges autorisait à « ajouter ou modifier selon les recommandations ». Ce document liste
ce qui a été **modifié**, ce qui est **proposé** et ce qui **doit être décidé par l'ORTM**.

## 1. Décisions attendues de l'ORTM

| N°  | Question                                                                                 | Réglage provisoire                               |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| D1  | Publier en ligne les résultats BAC/DEF et les CV (données personnelles) ?                | Publication bloquée sans permission spéciale     |
| D2  | Compte Google propriétaire de la chaîne YouTube et projet Google Cloud                   | Directs simulés (`LIVE_PROVIDER=fake`)           |
| D3  | Adresse X (Twitter) officielle                                                           | Vide                                             |
| D4  | Chaîne de diffusion de Performance, Mondial Sports, Farikolo Niènadjè, Sports et Musique | ORTM 1, modifiable                               |
| D5  | Conservation de l'historique de connexion                                                | 365 jours                                        |
| D6  | Un éditeur peut-il publier sans administrateur ?                                         | Non                                              |
| D7  | Hébergement des données (pays, souveraineté)                                             | Render, région Francfort (fichier `render.yaml`) |
| D8  | Sources HLS/audio des chaînes et radios en continu                                       | Champs vides, saisis par l'administration        |

## 2. Contradictions du document initial, résolues

| Sujet                           | Problème                                                | Solution retenue                                                                        |
| ------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Cycle éditorial                 | Deux versions différentes                               | Fusion : BROUILLON → EN_RELECTURE → A_CORRIGER / APPROUVE → PLANIFIE / PUBLIE → ARCHIVE |
| Super-Admin « modifie le code » | Contredit par « jamais depuis le CMS »                  | Aucun éditeur de code ; Git, revue et CI uniquement                                     |
| « Voyages, destinations »       | Reliquat d'un autre projet                              | Remplacé par le contrôle d'accès sur articles, médias, directs, documents               |
| « Malii »                       | Doublon de « Mali »                                     | Écarté                                                                                  |
| « Bibliographie » des DG        | Il s'agit de biographies                                | Type `BIOGRAPHIE_DG`                                                                    |
| Liens internes                  | « Nouvelle fenêtre » puis « même onglet de préférence » | Interne : même onglet. Externe : nouvel onglet avec `rel="noopener noreferrer"`         |
| Middleware Next.js              | `middleware.ts` et `proxy.ts` cités                     | `proxy.ts` (Next.js 16), utilisé seulement pour rediriger, jamais comme seul contrôle   |
| PythonAnywhere                  | Cité comme hébergeur possible                           | N'exécute pas Node.js : Render ou Railway                                               |

## 3. Technologies modifiées

| Prévu                  | Retenu                            | Motif                                                                                          |
| ---------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| Auth.js / NextAuth     | Authentification dans l'API + BFF | Auth.js v5 est encore en bêta (`5.0.0-beta.32`) ; l'API doit aussi servir l'application mobile |
| Middleware pour le JWT | Sessions en base + JWT court      | Révocation immédiate ; un JWT seul reste valable jusqu'à son expiration                        |
| bcrypt                 | Argon2id                          | Recommandation OWASP, résistant aux cartes graphiques                                          |
| Cloudinary             | S3 générique                      | Pas de dépendance à un fournisseur propriétaire ; R2, Garage, SeaweedFS ou AWS au choix        |
| class-validator        | Zod (Standard Schema)             | NestJS 12 le prend en charge nativement ; schémas partagés avec le site                        |
| Apollo                 | GraphQL Yoga                      | GraphiQL intégré, licence MIT                                                                  |
| Jest                   | Vitest                            | Compatible avec NestJS 12 (modules ES) et demandé pour le front : un seul outil                |
| Redis / file d'attente | Tâches SQL idempotentes           | Un serveur de moins à payer et à surveiller ; remplaçable plus tard                            |

## 4. Propositions pour les directs YouTube

1. **Régie recommandée : encodeur (OBS, vMix) + YouTube.** Le site crée le direct, remet l'adresse et la
   clé d'envoi à l'opérateur habilité, puis démarre et termine la diffusion. C'est ce qui est livré.
2. **« Filmer depuis le navigateur »** n'est pas possible directement : YouTube reçoit du RTMP(S)/HLS, pas
   le flux WebRTC d'une webcam. Proposition de phase 3 : passerelle libre **MediaMTX** (WebRTC → RTMPS),
   sur un serveur dédié (ni Vercel ni Render gratuit).
3. **Limite de 12 heures** : YouTube n'archive pas automatiquement un direct plus long. La plateforme
   alerte la régie à 11 h 30. Les chaînes diffusées 24 h/24 doivent utiliser un flux HLS, pas ce module.
4. **Écran d'autorisation Google** : le projet doit passer du mode « Test » à « Production », sinon le jeton
   de rafraîchissement expire au bout de 7 jours.
5. **Vérifier avant l'ouverture** que la chaîne a le droit de diffuser en direct et que l'intégration
   (embed) de ses directs sur un site externe est permise.

## 5. Propositions pour le front-end (phase 2)

- Next.js 16 (App Router), React 19, Tailwind CSS 4, TanStack Query, React Hook Form + schémas Zod
  existants, hls.js chargé à la demande, Playwright, MSW pour simuler l'API.
- **BFF** : les jetons restent dans des cookies `HttpOnly`, `Secure`, `SameSite=Lax` du domaine du site ;
  le navigateur ne les voit jamais. Protection CSRF par vérification d'origine et jeton.
- Rendu : accueil et articles en ISR (revalidation par étiquette après publication) ; back-office dynamique.
- **Application installable (PWA)** et mode « données réduites » : pertinent sur réseau mobile lent.
- **Langues** : prévoir le bambara dès la structure des URL (`/bm`), même sans contenu au départ.
- Identité : vert, jaune et rouge du logo ; le jaune n'est jamais utilisé comme couleur de texte sur blanc
  (contraste insuffisant pour WCAG AA).
- Logos fournis en 80 × 21 px : insuffisants pour les écrans actuels. **Fournir des SVG officiels**, ainsi
  que les logos des trois radios, absents du dossier `images`.

## 6. Améliorations proposées ensuite

| Priorité | Proposition                                                            |
| -------- | ---------------------------------------------------------------------- |
| Haute    | Antivirus (ClamAV) sur les documents téléversés                        |
| Haute    | Sauvegardes quotidiennes testées et procédure de restauration écrite   |
| Moyenne  | Redimensionnement et retrait des métadonnées GPS des photos (sharp)    |
| Moyenne  | Envoi effectif de la lettre d'information (gabarits, file d'envoi)     |
| Moyenne  | Notifications internes (article à relire, direct proche de 12 h)       |
| Moyenne  | Clés d'accès (passkeys) en complément du TOTP                          |
| Basse    | Statistiques d'audience sans traceur (Plausible ou Umami auto-hébergé) |
