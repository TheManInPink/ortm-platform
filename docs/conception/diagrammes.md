# Diagrammes de conception

Ces diagrammes sont générés à partir des fichiers de `docs/conception/mermaid`. Pour les modifier, on change le fichier `.mmd` puis on lance `pnpm diagrams`.

## Cas d'utilisation : qui peut faire quoi sur la plateforme.

```mermaid
%% Cas d'utilisation : qui peut faire quoi sur la plateforme.
flowchart LR
  %% Les acteurs, à gauche.
  V([Visiteur])
  J([Journaliste])
  E([Éditeur])
  A([Administrateur])
  S([Super-Admin])
  O([Opérateur de direct])

  %% Les cas d'utilisation, regroupés par espace.
  subgraph Site public
    UC1(Lire les actualités, JT et émissions)
    UC2(Regarder un direct ou un replay)
    UC3(Filtrer les communiqués par date)
    UC4(S'inscrire à la lettre d'information)
  end
  subgraph Rédaction
    UC5(Rédiger et soumettre un article)
    UC6(Relire : approuver ou renvoyer)
    UC7(Publier, planifier, archiver)
    UC8(Mettre à la une)
  end
  subgraph Régie
    UC9(Planifier un direct YouTube)
    UC10(Démarrer et terminer le direct)
  end
  subgraph Administration
    UC11(Gérer les comptes et permissions)
    UC12(Modifier les paramètres du site)
    UC13(Transférer le rôle Super-Admin)
    UC14(Consulter le journal d'audit)
  end

  %% Les liens acteur / cas.
  V --> UC1 & UC2 & UC3 & UC4
  J --> UC5
  E --> UC5 & UC6 & UC8
  A --> UC6 & UC7 & UC8 & UC11 & UC14
  O --> UC9 & UC10
  S --> UC11 & UC12 & UC13 & UC14
```

## Modèle entité-association simplifié (les colonnes techniques sont omises).

```mermaid
%% Modèle entité-association simplifié (les colonnes techniques sont omises).
erDiagram
  ROLE ||--o{ USER : "attribué à"
  ROLE ||--o{ ROLE_PERMISSION : contient
  PERMISSION ||--o{ ROLE_PERMISSION : "fait partie de"
  PERMISSION ||--o{ USER_PERMISSION : "accordée à"
  USER ||--o{ USER_PERMISSION : reçoit
  USER ||--o{ SESSION : ouvre
  USER ||--o{ LOGIN_EVENT : "laisse une trace"
  USER ||--o{ ARTICLE : écrit
  USER ||--o{ ARTICLE_REVIEW : relit
  USER ||--o{ AUDIT_LOG : "est l'auteur de"
  ARTICLE ||--o{ ARTICLE_REVISION : "a des versions"
  ARTICLE ||--o{ ARTICLE_REVIEW : "est relu par"
  ARTICLE }o--o{ CATEGORY : "classé dans"
  REGION |o--o{ ARTICLE : concerne
  MEDIA_ASSET |o--o{ ARTICLE : illustre
  CHANNEL ||--o{ NEWSCAST_SLOT : "diffuse à heure fixe"
  NEWSCAST_SLOT ||--o{ NEWSCAST : "a des éditions"
  CHANNEL ||--o{ PROGRAM : diffuse
  PROGRAM ||--o{ EPISODE : contient
  REGION |o--o{ PROGRAM : "liée à"
  CHANNEL |o--o{ LIVE_EVENT : "porte le direct"
  USER ||--o{ LIVE_EVENT : planifie
  MEDIA_ASSET |o--o{ COMMUNIQUE : "pièce jointe"
  MEDIA_ASSET |o--o{ INSTITUTIONAL_DOCUMENT : fichier

  USER {
    uuid id
    string email
    string username
    enum status
    bool superAdminSlot "TRUE pour un seul compte"
    bool mfaEnabled
  }
  ARTICLE {
    uuid id
    string slug
    string title
    enum status "BROUILLON ... ARCHIVE"
    int version "verrou optimiste"
    datetime scheduledAt
    datetime publishedAt
    bool isFeatured
  }
  LIVE_EVENT {
    uuid id
    string slug "même adresse pour direct et replay"
    enum status "PLANIFIE ... REPLAY_DISPONIBLE"
    string externalId "vidéo YouTube"
    datetime startedAt
    datetime endedAt
  }
  AUDIT_LOG {
    bigint id
    string action
    string entityType
    json details
    string requestId
  }
```

## Séquence du parcours prioritaire : de la rédaction à la lecture publique.

```mermaid
%% Séquence du parcours prioritaire : de la rédaction à la lecture publique.
sequenceDiagram
  autonumber
  actor J as Journaliste
  actor E as Éditeur
  actor A as Administrateur
  actor V as Visiteur
  participant API as API NestJS
  participant DB as PostgreSQL

  J->>API: POST /admin/articles (titre, texte, catégories)
  API->>DB: article BROUILLON + version 1 + audit
  API-->>J: 201 article créé
  J->>API: POST /transitions SOUMETTRE (version 1)
  API->>DB: UPDATE … WHERE version = 1 (verrou optimiste)
  API-->>J: 200 EN_RELECTURE
  E->>API: POST /transitions APPROUVER (version 2)
  Note over API: refusé si l'éditeur est l'auteur (quatre yeux)
  API->>DB: statut APPROUVE + relecture enregistrée
  API-->>E: 200
  A->>API: POST /transitions PUBLIER (version 3)
  API->>DB: statut PUBLIE, publishedAt = maintenant
  API-->>A: 200
  V->>API: GET /articles/{slug} (sans compte)
  API->>DB: seulement PUBLIE, publishedAt ≤ maintenant, non supprimé
  API-->>V: 200 champs publics uniquement
```

## Séquence d'un direct YouTube et de son replay.

```mermaid
%% Séquence d'un direct YouTube et de son replay.
sequenceDiagram
  autonumber
  actor O as Opérateur
  participant OBS as Encodeur (OBS)
  participant API as API NestJS
  participant YT as YouTube
  participant DB as PostgreSQL
  actor V as Visiteur

  O->>API: POST /admin/lives (titre, heure)
  API->>YT: créer le direct + le flux, les relier
  API->>DB: LiveEvent PLANIFIE (videoId, jamais la clé)
  O->>API: GET /admin/lives/{id}/ingest
  API->>YT: lire l'adresse et la clé
  API-->>O: adresse + clé (consultation auditée)
  O->>OBS: coller la clé, lancer l'envoi
  OBS->>YT: flux RTMPS
  O->>API: POST /start
  API->>YT: transition « live »
  API->>DB: EN_DIRECT
  V->>API: GET /lives/{slug}
  API-->>V: lecteur YouTube (youtube-nocookie)
  O->>API: POST /end
  API->>YT: transition « complete »
  API->>DB: TERMINE (visible tout de suite dans /replays)
  loop chaque minute
    API->>YT: état de la vidéo ?
    YT-->>API: traitée, publique, intégrable
    API->>DB: REPLAY_DISPONIBLE
  end
  V->>API: GET /lives/{slug} (même adresse)
  API-->>V: replay
```

## Cycle de vie d'un article (même table que packages/domain/src/lib/editorial.ts).

```mermaid
%% Cycle de vie d'un article (même table que packages/domain/src/lib/editorial.ts).
stateDiagram-v2
  [*] --> BROUILLON: créer
  BROUILLON --> EN_RELECTURE: SOUMETTRE
  A_CORRIGER --> EN_RELECTURE: SOUMETTRE
  EN_RELECTURE --> APPROUVE: APPROUVER
  EN_RELECTURE --> A_CORRIGER: DEMANDER_CORRECTION (commentaire)
  APPROUVE --> A_CORRIGER: DEMANDER_CORRECTION
  APPROUVE --> PUBLIE: PUBLIER
  APPROUVE --> PLANIFIE: PLANIFIER (date future)
  PLANIFIE --> PUBLIE: échéance (tâche automatique)
  PLANIFIE --> APPROUVE: DEPLANIFIER
  PUBLIE --> A_CORRIGER: DEPUBLIER (motif)
  BROUILLON --> ARCHIVE: ARCHIVER (motif)
  A_CORRIGER --> ARCHIVE: ARCHIVER
  APPROUVE --> ARCHIVE: ARCHIVER
  PLANIFIE --> ARCHIVE: ARCHIVER
  PUBLIE --> ARCHIVE: ARCHIVER
  ARCHIVE --> BROUILLON: RESTAURER
```

## Cycle de vie d'un direct (même table que packages/domain/src/lib/live.ts).

```mermaid
%% Cycle de vie d'un direct (même table que packages/domain/src/lib/live.ts).
stateDiagram-v2
  [*] --> PLANIFIE: planifier
  PLANIFIE --> EN_TEST: test privé
  PLANIFIE --> EN_DIRECT: démarrer
  EN_TEST --> EN_DIRECT: démarrer
  PLANIFIE --> ANNULE: annuler
  EN_TEST --> ANNULE: annuler
  EN_DIRECT --> TERMINE: terminer (seule sortie possible)
  TERMINE --> REPLAY_DISPONIBLE: vidéo prête chez YouTube
  TERMINE --> REPLAY_INDISPONIBLE: vidéo supprimée
  REPLAY_DISPONIBLE --> REPLAY_INDISPONIBLE: vidéo retirée ou privée
  REPLAY_INDISPONIBLE --> REPLAY_DISPONIBLE: vidéo rétablie
  ANNULE --> [*]
  note right of TERMINE
    Visible dans /replays dès ce moment,
    avec le message « en préparation ».
  end note
```

## Connexion, renouvellement des jetons et détection d'un vol de jeton.

```mermaid
%% Connexion, renouvellement des jetons et détection d'un vol de jeton.
sequenceDiagram
  autonumber
  actor U as Utilisateur
  participant BFF as Next.js (BFF, cookies HttpOnly)
  participant API as API NestJS
  participant DB as PostgreSQL

  U->>BFF: identifiant + mot de passe (+ code TOTP)
  BFF->>API: POST /auth/login
  API->>DB: vérifier Argon2id, compter les échecs
  API->>DB: créer la session (empreinte du jeton seulement)
  API-->>BFF: jeton d'accès 15 min + jeton de renouvellement
  BFF-->>U: cookies HttpOnly, Secure, SameSite
  Note over BFF,API: 15 minutes plus tard
  BFF->>API: POST /auth/refresh (jeton R1)
  API->>DB: R1 = jeton courant ? oui : rotation vers R2
  API-->>BFF: nouveaux jetons (R2)
  Note over API: si R1 revient plus tard, c'est un vol probable
  BFF->>API: POST /auth/refresh (R1 de nouveau)
  API->>DB: session fermée (REUTILISATION) + audit
  API-->>BFF: 401
```

## Déploiement visé : site sur Vercel, API et base sur Render, médias sur un stockage S3,

```mermaid
%% Déploiement visé : site sur Vercel, API et base sur Render, médias sur un stockage S3,
%% supervision et sauvegardes sur une machine à part, chez un autre hébergeur.
flowchart LR
  subgraph Internet
    N([Navigateur])
    M([Application mobile, plus tard])
  end
  subgraph Vercel
    W[Site public Next.js]
    AD[Back-office Next.js]
  end
  subgraph Render[Render, réseau privé]
    API[API NestJS]
    DB[(PostgreSQL 18)]
  end
  subgraph Secours[Petite machine, autre hébergeur]
    UK[Uptime Kuma]
    SV[Sauvegarde quotidienne]
  end
  GT[GlitchTip : erreurs]
  OT[Collecteur OpenTelemetry]
  S3B[(Stockage S3 des sauvegardes, chiffrées)]
  S3[(Stockage S3 : R2, Garage…)]
  YT[YouTube Data API]
  SMTP[Serveur SMTP]
  GH[GitHub Actions]

  N -- HTTPS --> W
  N -- HTTPS --> AD
  M -- HTTPS + jeton --> API
  W -- HTTPS --> API
  AD -- HTTPS --> API
  API --> DB
  API --> S3
  API --> YT
  API --> SMTP
  API -. erreurs .-> GT
  W -. erreurs .-> GT
  AD -. erreurs .-> GT
  API -. traces et mesures .-> OT
  UK -- sonde --> API
  UK -- sonde --> W
  SV -- pg_dump --> DB
  SV -- fichier chiffré --> S3B
  SV -- réussite ou échec --> UK
  UK -- alerte --> SMTP
  GH -- CI verte --> Render
  GH -- CI verte --> Vercel
```
