# Tests de bout en bout du site public (`apps/web-e2e`)

Ces tests Playwright ouvrent le site dans un vrai navigateur (Chromium). Ils vérifient ce que les tests Vitest ne peuvent pas voir : la vraie réponse HTTP de Next.js, le cache ISR, les redirections de `proxy.ts`, le clavier, et l'accessibilité de la page entière.

```bash
pnpm exec playwright install chromium   # une seule fois, pour télécharger le navigateur
pnpm nx e2e web-e2e
```

Nx compile d'abord l'application. Playwright démarre ensuite deux serveurs. Le premier est une fausse API (`tools/fake-api.mjs`) sur le port 3190. Elle exécute pour de vrai les requêtes GraphQL du site sur le contrat de l'API (`apps/api/contract/schema.graphql`), avec des données de démonstration : quinze articles, douze communiqués, des rubriques, des régions, cinq chaînes, des journaux, des émissions avec leurs épisodes, quatre directs (en cours, annoncé, replay disponible, test privé) et dix-sept documents de la Direction (treize appels d'offres dont un clos, deux tarifs dont un tableur, deux biographies dont une sans fichier). Une requête du site qui ne respecte plus le contrat échoue donc ici. Elle répond aussi aux routes REST dont le site a besoin (anciennes adresses, lettre d'information, images), et elle sert deux faux flux : un son WAV muet pour Radio Mali et les épisodes, et un flux HLS toujours en panne pour la Chaîne 2, dont elle compte les demandes. La commande `/__test/direct` change le statut d'un direct, comme une action de la régie. Pour chaque requête GraphQL, elle note si le secret partagé et l'adresse d'un visiteur étaient présents : un test vérifie ainsi qu'une liste est lue au nom du serveur et une recherche au nom du visiteur. Le second serveur est l'application compilée (`next start`) sur le port 3100, branchée sur cette fausse API. Ces ports sont propres aux tests : un `pnpm dev:web` déjà lancé ne gêne pas.

On n'utilise pas la vraie API ici. Elle aurait besoin de PostgreSQL et de ses migrations, et les tests dépendraient de son contenu. Les tests passent l'un après l'autre (`workers: 1`), parce qu'ils changent l'état de la fausse API. Avant chaque test, `resetSite` (dans `src/support/fake-api.ts`) remet les données de départ, puis appelle `/api/revalidate` avec le secret des tests pour vider le cache du site. Sans cela, une page gardée en cache par un essai précédent pourrait fausser le résultat.

Les fichiers de test suivent les parties du site. `socle.spec.ts` vérifie les en-têtes de sécurité, le lien d'évitement, l'identifiant de requête, la page 404 et le message de panne. `accueil.spec.ts` vérifie l'en-tête, l'horloge (dans le fuseau de Bamako), l'ordre du héros, la pause du bandeau et le cas `prefers-reduced-motion`, le bloc des communiqués et la lettre d'information. `articles.spec.ts` vérifie la pagination et les filtres dans l'adresse, le bouton de réinitialisation, la recherche et les pages d'article, de rubrique, de région et de communiqués. `seo.spec.ts` vérifie les métadonnées, le JSON-LD, le plan du site, `robots.txt`, les redirections 301 et le rafraîchissement par `/api/revalidate`. `lettre.spec.ts` vérifie les pages ouvertes depuis les courriels. `audiovisuel.spec.ts` vérifie les liens de la navigation et du héros, les filtres des journaux, les onglets des émissions, la page d'une émission de radio, les radios, la rubrique Sport et la page des directs. Il vérifie aussi les lecteurs : aucun ne démarre seul (`autoplay` faux, en pause, `preload="none"`), le lecteur YouTube n'arrive qu'au clic avec `autoplay=0`, un flux HLS en panne affiche « Flux indisponible » puis redemande le flux au clic sur « Réessayer », hls.js n'est téléchargé que par la page qui en a besoin, et changer de page arrête la balise audio et retire sa source. Enfin, la page d'un direct est suivie à la même adresse de l'annonce jusqu'au replay. `supervision.spec.ts` vérifie qu'une erreur du serveur et une erreur du navigateur arrivent au suivi des erreurs avec le bon identifiant et sans ce que le visiteur a tapé (la fausse API joue aussi le rôle de GlitchTip), et que les mesures de vitesse partent quand la page est quittée. `direction.spec.ts` vérifie les trois rubriques de la Direction, les cartes (type, état « Ouvert » ou « Clos », date limite, poids et type du fichier, vrai téléchargement), la pagination des treize appels d'offres, la biographie sans fichier, la page 404 d'une rubrique inconnue et la page d'un communiqué. Le lecteur YouTube est remplacé par une petite page locale (`stubYouTube`) : les tests ne dépendent pas d'Internet.

Il y a deux projets Playwright. `chromium` est un ordinateur de bureau et lance tous les fichiers sauf `mobile.spec.ts`. `mobile-320` est un téléphone de 320 pixels de large, la largeur minimale de WCAG 1.4.10 (« Redistribution »). Il lance `accessibilite.spec.ts` et `mobile.spec.ts`. `accessibilite.spec.ts` passe chaque type de page dans axe-core (`@axe-core/playwright`) avec les règles WCAG 2.0, 2.1 et 2.2 des niveaux A et AA, et échoue à la moindre erreur. axe ne trouve qu'une partie des problèmes, alors les parcours au clavier des autres fichiers le complètent. `mobile.spec.ts` vérifie qu'aucune page ne défile de gauche à droite à 320 pixels.

Le serveur Next.js des tests reçoit ses variables dans `playwright.config.mts` : l'adresse de la fausse API, l'adresse du site, les secrets de test, et `APP_ENV=production`. Cette dernière est fixée parce que Nx charge le `.env` du poste, qui contient `APP_ENV=development` : le site fermerait alors `robots.txt`, alors qu'en CI il n'y a pas de `.env`.

En CI, un test qui échoue est rejoué une fois, avec une trace complète. Les rapports sont dans `test-output`, et la CI les garde sept jours quand un test échoue.

## Le bloc `nx` de `package.json`

Le format JSON n'accepte pas les commentaires, alors les explications sont ici.

| Clé                     | À quoi elle sert                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                  | Nom du projet dans Nx : `web-e2e`.                                                                                                      |
| `tags`                  | `scope:web` comme l'application testée. `type:e2e` : ces tests n'importent aucun projet, ils passent par le navigateur.                 |
| `implicitDependencies`  | Le projet dépend de `web` sans l'importer : si l'application change, Nx relance ces tests.                                              |
| `targets.e2e.dependsOn` | Compile `web` avant de lancer Playwright, qui démarre ensuite `next start`.                                                             |
| `targets.e2e.inputs`    | Les fichiers du projet, ceux des projets dont il dépend, `tools/fake-api.mjs`, le contrat GraphQL de l'API et la version de Playwright. |

La cible `e2e` elle-même est créée par le greffon `@nx/playwright` à partir de `playwright.config.mts`.

## Configuration TypeScript

`tsconfig.json` hérite des options communes. Il ajoute les types de Node.js, accepte les fichiers JavaScript (`allowJs`) et écrit ses déclarations dans `out-tsc/playwright`. Il couvre la configuration de Playwright et les fichiers de `src`, sans les configurations d'ESLint ni les rapports de `test-output`.
