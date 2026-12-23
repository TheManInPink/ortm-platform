# Feuille de route et prompts

Voici la suite du projet, découpée en étapes à faire **dans l'ordre**. Chaque étape a son prompt, prêt à copier dans Claude Code.

Pour éviter les conflits, on suit toujours la même règle : une étape commence quand la précédente est fusionnée dans `main`. Chaque prompt demande donc de partir d'un `main` à jour, sur une nouvelle branche, et de finir par une pull request avec une CI verte.

Avant la première étape, il faut fusionner les PR #1 à #4 dans l'ordre et protéger `main` (voir `docs/runbooks/flux-git.md`).

## Règles communes à tous les prompts

Chaque prompt se termine par la même phrase, qu'il faut garder :

> Contraintes : pnpm uniquement, générateurs Nx pour créer les projets, dernières versions stables compatibles entre elles, commentaires en français sur chaque instruction ou bloc, ton simple. Respecte les règles Nx du dépôt (tags scope et type). Mets à jour docs/RAPPORT-TECHNIQUE.md et le README. Travaille sur une nouvelle branche depuis main à jour, puis ouvre une pull request. La CI doit être verte.

## Étape 1. Compléter les contrats d'API pour les fronts

**Faite dans la PR #5**, arrivée dans `main` avec la PR #7. La PR #8 ajoute ce qui manquait : les valeurs de tri écrites dans le schéma GraphQL et le type `Sorts` du client. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans le dépôt ortm-platform, complète l'API avant le développement des fronts.
1. GraphQL doit couvrir tout ce que le site public affiche : ajoute les requêtes home, settings,
   programs, program(slug), documents, communiqueArchive et newscastSlots, en appelant les services
   existants (aucune logique en double). Même validation Zod que REST.
2. Ajoute un paramètre de tri documenté (liste fermée de valeurs) sur les listes d'articles,
   de journaux et de documents.
3. Protège /docs et GraphiQL par une authentification HTTP Basic quand APP_ENV=staging
   (variables DOCS_USER et DOCS_PASSWORD), et garde-les fermés en production.
4. Crée la bibliothèque packages/api-client (tags scope:shared, type:data) qui génère les types
   TypeScript à partir de apps/api/contract/openapi.json (openapi-typescript) et de schema.graphql
   (GraphQL Code Generator), avec une cible Nx « generate » et un contrôle en CI.
5. Ajoute les tests de bout en bout correspondants et régénère les contrats (pnpm contract).
[Contraintes communes]
```

## Étape 2. Créer les deux applications Next.js

**Faite dans la PR #9.** Les deux applications ont une page d'accueil qui appelle l'API, la bibliothèque `packages/ui` porte le thème aux couleurs des logos (contrastes vérifiés par un test), et la CI lance les tests Playwright et construit les images Docker. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans ortm-platform, génère deux applications Next.js 16 avec @nx/next : apps/web (site public,
tags scope:web, type:app, port 3000) et apps/admin (back-office, tags scope:admin, type:app,
port 3001). Ajoute packages/ui (scope:shared, type:ui) pour les composants communs, avec
Tailwind CSS 4 et des couleurs tirées de images/logos (vert, jaune, rouge, avec un contraste
WCAG AA pour le texte). Mets en place pour les deux : Vitest + React Testing Library, Playwright,
ESLint avec les règles de frontières, proxy.ts (Next.js 16) et une page d'accueil minimale qui
appelle /api/v1/health/ready. Le back-office ne doit jamais être indexé (noindex, robots).
Ajoute les deux applications à la CI et au docker-compose (profil « fronts »).
[Contraintes communes]
```

## Étape 3. Parcours de rédaction dans le back-office

**Faite dans la PR #10.** Le back-office a sa connexion par BFF (jetons dans des cookies `HttpOnly`, renouvellement, protection CSRF), les deux écrans obligatoires du compte et tout le circuit d'un article. Un parcours Playwright le suit sur la vraie API, de la journaliste à l'administratrice. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans apps/admin, réalise le parcours de rédaction complet en utilisant l'API existante.
1. BFF : connexion (identifiant + mot de passe + code TOTP si demandé), jetons gardés dans des
   cookies HttpOnly, Secure, SameSite=Lax côté Next.js, renouvellement automatique, protection
   CSRF (vérification de l'origine et jeton), déconnexion. Le navigateur ne voit jamais de jeton.
2. Écrans obligatoires du compte : changement du mot de passe provisoire, activation de la
   double authentification avec QR code et codes de secours.
3. Articles : liste filtrable, création et modification (React Hook Form + schémas Zod de
   @ortm/domain), téléversement de l'illustration, boutons d'action selon /auth/me et
   availableActions, conflit 409 avec proposition de recharger, alerte avant de quitter sans
   enregistrer, confirmation des actions destructives, boutons désactivés pendant l'envoi.
4. Tests : Vitest (au moins rendu, interaction, appel d'API simulé avec MSW, cas d'erreur,
   validation de formulaire) et Playwright pour le parcours journaliste → éditeur → admin.
[Contraintes communes]
```

## Étape 4. Site public : accueil et articles

**Faite dans la PR #14.** Le site public a sa mise en page commune (logo des réglages, horloge du navigateur, bandeau « À LA UNE » avec pause, bloc des communiqués, pied de page avec lettre d'information), l'accueil, les listes et les pages d'articles, de rubriques, de régions et de communiqués. Les pages sont en ISR et l'API appelle `/api/revalidate` après chaque publication. Le référencement (métadonnées, JSON-LD, plan du site, robots.txt, redirections 301) et l'accessibilité (axe dans Playwright, sur ordinateur et à 320 pixels) sont vérifiés par les tests. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans apps/web, construis le portail public en lecture seule (sans compte).
1. Mise en page commune : en-tête avec logo venant de /settings, horloge en temps réel rendue
   côté client seulement (Intl.DateTimeFormat, fuseau du navigateur affiché), bandeau « À LA UNE »
   qui défile avec bouton pause, contrôle au clavier et respect de prefers-reduced-motion, bloc
   « Communiqué du Conseil des ministres » avec filtres jour, mois et année, pied de page avec
   lettre d'information, adresse et réseaux, année du copyright calculée.
2. Pages : accueil (héros : direct, puis journaux du jour, puis articles), liste d'articles avec
   filtres et pagination dans l'URL et bouton de réinitialisation, page article, catégories,
   régions.
3. Données en GraphQL via packages/api-client, rendu ISR, et une route /api/revalidate protégée
   par secret que l'API appelle après chaque publication (ajoute cet appel dans l'API).
4. SEO : metadata, canonical, Open Graph, JSON-LD NewsArticle, sitemap des contenus publiés,
   robots.txt, redirections 301 lues depuis /redirects/resolve dans proxy.ts.
5. Accessibilité WCAG 2.2 AA vérifiée avec axe dans Playwright, mobile dès 320 px.
[Contraintes communes]
```

## Étape 5. Audiovisuel : journaux, émissions, radios et directs

**Faite dans la PR #19.** Le site a les journaux télévisés filtrés par chaîne, créneau et date, les émissions avec un onglet par chaîne, les pages des radios, la rubrique Sport et la page d'un direct qui devient celle de son replay. Les trois lecteurs (YouTube sans cookie, HLS avec hls.js chargé à la demande, audio du navigateur) ne démarrent jamais seuls, affichent « Flux indisponible » avec « Réessayer » et un lien vers les replays, et sont nettoyés au changement de page. Le back-office a sa régie des directs, relue toutes les 10 secondes, avec la clé affichée à la demande et l'alerte des 12 heures. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans apps/web et apps/admin, ajoute l'audiovisuel.
1. Site : journaux télévisés filtrés par chaîne, créneau et date ; émissions (Tout, ORTM 1,
   ORTM 2, Chaîne 2, Radio Mali, Radio Rurale) ; pages des radios ; rubrique Sport ; page de direct
   qui devient la page du replay à la même adresse.
2. Lecteurs : YouTube en youtube-nocookie, flux HLS avec hls.js chargé à la demande, audio natif.
   Jamais de lecture automatique avec le son, message « Flux indisponible » avec bouton pour
   réessayer et lien vers le replay, nettoyage du lecteur quand on change de page.
3. Back-office : régie des directs (planifier, afficher la clé à la demande avec bouton copier,
   tester, démarrer, terminer, annuler) avec l'état rafraîchi régulièrement et l'alerte des 12 h.
4. Tests Vitest et Playwright (avec LIVE_PROVIDER=fake).
[Contraintes communes]
```

## Étape 6. Institution et réglages

**Faite dans la PR #21.** Le site a la page de chaque communiqué et les pages de la Direction générale : appels d'offres avec leur date limite et leur état, tarifs et biographies des anciens directeurs généraux, en cartes qui annoncent le type et le poids du fichier. Le back-office gère les communiqués, les documents de la Direction, les réglages du site (logo, photo du Conseil, coordonnées, réseaux), les comptes et leurs permissions dans les limites de l'API, les redirections, et montre le journal d'audit et les abonnés. Chaque page refuse l'accès sans la bonne permission, et les tests Playwright vérifient que l'API refuse aussi les requêtes forgées. Le prompt reste ici pour garder la trace de ce qui a été demandé.

Une partie était déjà faite à l'étape 4, parce que la mise en page commune en avait besoin : la page des communiqués avec ses filtres jour, mois et année, l'inscription à la lettre d'information et les pages de confirmation et de désinscription. Il reste les autres pages de la Direction et tout le back-office.

```text
Dans apps/web et apps/admin, ajoute les communiqués (filtres jour, mois, année), la Direction
(appels d'offres avec date limite, tarifs, biographies des anciens DG, en cartes avec type, date,
poids du fichier et téléchargement), l'inscription à la lettre d'information avec double
consentement, et dans le back-office : réglages du site (logo, photo du Conseil, coordonnées,
réseaux), gestion des comptes et des permissions (dans les limites de l'API), redirections et
consultation du journal d'audit. Tests Vitest et Playwright, dont les refus de permission.
[Contraintes communes]
```

## Étape 7. Fichiers, file de tâches et import

**Faite dans la PR #22.** Les fichiers peuvent aller dans Cloudflare R2 ou dans Garage (MinIO écarté, son édition libre n'étant plus maintenue), et un fichier privé ne s'ouvre que par une URL signée de cinq minutes. Les images sont réduites et perdent leurs métadonnées avec sharp, et les documents sont analysés par ClamAV avant de pouvoir être publiés. pg-boss envoie la lettre d'information par paquets, avec nouvelles tentatives, et le back-office suit la file et relance une tâche abandonnée. Le script `pnpm import:ancien-site` reprend les articles de ortm.ml depuis un export JSON, avec `--dry-run`, les redirections 301 et un journal des erreurs. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans ortm-platform, prépare le passage à l'échelle des contenus.
1. Stockage : configure un service S3 (Cloudflare R2 ou Garage auto-hébergé ; vérifie l'état
   actuel de l'édition libre de MinIO avant de la choisir), avec des URL signées pour les fichiers
   privés.
2. Images : redimensionnement et suppression des métadonnées (GPS) avec sharp ; analyse antivirus
   des documents avec ClamAV avant publication.
3. File de tâches : pg-boss (pas de Redis nécessaire) pour l'envoi de la lettre d'information et
   les tâches longues, avec nouvelles tentatives et suivi.
4. Import de l'ancien site ortm.ml : script avec un mode --dry-run qui affiche ce qui serait fait,
   correspondance des anciennes URL vers les nouvelles (table redirects), journal des erreurs.
[Contraintes communes]
```

## Étape 8. Supervision, journaux et sauvegardes

**Faite dans la PR #23.** Les erreurs de l'API et des deux fronts vont dans GlitchTip, reconstruites à partir d'une liste fermée pour ne contenir aucune donnée personnelle, et reliées aux journaux et aux traces par le `requestId`. L'API envoie ses traces et ses mesures avec OpenTelemetry, et y ajoute les Web Vitals du site. Uptime Kuma surveille l'API, l'accueil et la sauvegarde, et `pnpm supervision:essai` vérifie les alertes avec de vraies pannes. La base est sauvegardée chaque nuit, chiffrée avec age, et `pnpm sauvegarde:essai` refait une restauration complète et chronométrée. Il reste à faire en ligne ce qui demande un compte : la petite machine d'Uptime Kuma, le stockage des sauvegardes et la garde de la clé privée. Le prompt reste ici pour garder la trace de ce qui a été demandé.

```text
Dans ortm-platform, mets en place l'exploitation.
1. Erreurs : Sentry ou GlitchTip (libre) dans l'API et les deux fronts, sans aucune donnée
   personnelle ni secret, corrélées par requestId.
2. Traces et métriques : OpenTelemetry dans l'API ; Web Vitals côté site.
3. Disponibilité : sonde externe (Uptime Kuma ou Better Stack) sur /health/ready et la page
   d'accueil, avec une alerte testée pour de vrai.
4. Sauvegardes : tâche quotidienne pg_dump vers un stockage S3 séparé et chiffré, puis une
   restauration complète dans Docker, chronométrée et notée dans le runbook.
[Contraintes communes]
```

## Étape 9. Tests de sécurité et de charge

```text
Dans ortm-platform, ajoute à la CI : recherche de secrets avec gitleaks, analyse OWASP ZAP
(baseline) sur l'API de staging, Lighthouse CI sur le site (objectifs LCP ≤ 2,5 s, INP ≤ 200 ms,
CLS ≤ 0,1), et un scénario de charge k6 (accueil, liste d'articles, page article, connexion) avec
des seuils. Ajoute une Content-Security-Policy stricte aux deux fronts. Documente les résultats
et les corrections dans le rapport.
[Contraintes communes]
```

## Étape 10. Mise en production

```text
Dans ortm-platform, prépare la production : sites sur Vercel (web et admin, variables
d'environnement sans secret dans le code), API et base sur Render en offre payante avec
preDeployCommand pour les migrations, APP_ENV=production, domaines de l'ORTM derrière Cloudflare
(DNS, HTTPS, CDN, pare-feu), CORS sur les domaines exacts, tests de fumée de l'API et des sites
après chaque déploiement, et une checklist de recette signée par l'ORTM dans docs/runbooks.
[Contraintes communes]
```

## Pourquoi cet ordre

L'étape 1 vient d'abord parce que les deux fronts vont consommer ces contrats. Les étapes 2 à 6 suivent les priorités du cahier des charges : rédaction et lecture des articles, puis audiovisuel, puis institution. Les étapes 7 à 10 ne bloquent aucune fonctionnalité visible, mais elles sont nécessaires avant d'ouvrir le site au public.
