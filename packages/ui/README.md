# Composants communs (`packages/ui`)

Cette bibliothèque contient ce que le site public et le back-office partagent pour l'affichage : le thème Tailwind CSS 4 aux couleurs de l'ORTM, et quelques composants React. Elle ne touche ni à l'API ni à la base de données. Les règles Nx l'interdisent d'ailleurs : un projet `type:ui` ne peut importer que d'autres projets `type:ui` ou le domaine.

```tsx
// Dans le CSS global d'une application, après Tailwind.
@import 'tailwindcss';
@import '@ortm/ui/theme.css';

// Dans un composant.
import { ApiStatus, SkipLink } from '@ortm/ui';
```

## Les couleurs

Les trois couleurs de base viennent des logos de `images/logos` : le vert `#3aab3f`, le jaune `#f6d11f` et le rouge `#d9262c`. Le rouge est assez foncé pour écrire sur du blanc. Le vert et le jaune ne le sont pas : le vert du logo donne 2,97:1 sur du blanc, alors que les WCAG demandent 4,5:1 pour du texte (niveau AA). On a donc ajouté des teintes plus foncées pour le texte, et gardé les couleurs du logo pour le décor et les fonds.

Le thème retire les couleurs par défaut de Tailwind. Seules les couleurs ci-dessous existent, donc personne ne peut utiliser par erreur un gris ou un bleu qui n'a pas été vérifié.

| Classe Tailwind | Valeur    | Utilisation                                                   |
| --------------- | --------- | ------------------------------------------------------------- |
| `vert-50`       | `#ebf7ec` | fond des messages de réussite                                 |
| `vert-500`      | `#3aab3f` | vert du logo : pastilles et filets, jamais du texte           |
| `vert-700`      | `#29782c` | liens, boutons, contour de focus                              |
| `vert-900`      | `#174419` | texte sur fond vert clair                                     |
| `jaune-50`      | `#fefae9` | fond clair                                                    |
| `jaune-400`     | `#f6d11f` | jaune du logo : fond seulement, avec un texte couleur `encre` |
| `jaune-800`     | `#62540c` | seule teinte jaune lisible en texte sur du blanc              |
| `rouge-50`      | `#fbe9ea` | fond des messages d'erreur                                    |
| `rouge-600`     | `#d9262c` | rouge du logo, lisible sur du blanc                           |
| `rouge-700`     | `#ae1e23` | survol, bordures d'erreur                                     |
| `rouge-900`     | `#6d1316` | texte sur fond rouge clair                                    |
| `encre`         | `#1a1d1b` | texte principal, fond de l'en-tête du back-office             |
| `encre-douce`   | `#4a514c` | texte secondaire                                              |
| `papier`        | `#ffffff` | blanc                                                         |
| `fond`          | `#f6f7f4` | fond des pages                                                |

Voici les contrastes des associations utilisées pour du texte. Le test `src/lib/theme.spec.ts` lit les couleurs directement dans `theme.css` et refait le calcul : si quelqu'un change une couleur et que le contraste passe sous 4,5:1, le test échoue. Il vérifie aussi que le vert, le jaune et le rouge sont bien ceux du logo `ortm.svg`.

| Texte         | Fond                    | Contraste |
| ------------- | ----------------------- | --------- |
| `encre`       | `papier`                | 17,00:1   |
| `encre`       | `fond`                  | 15,81:1   |
| `encre-douce` | `papier`                | 8,16:1    |
| `encre-douce` | `fond`                  | 7,59:1    |
| `papier`      | `encre`                 | 17,00:1   |
| `vert-700`    | `papier` (et l'inverse) | 5,50:1    |
| `vert-700`    | `fond`                  | 5,12:1    |
| `vert-900`    | `vert-50`               | 10,15:1   |
| `encre`       | `jaune-400`             | 11,38:1   |
| `encre`       | `jaune-50`              | 16,24:1   |
| `jaune-800`   | `papier`                | 7,52:1    |
| `rouge-600`   | `papier` (et l'inverse) | 4,93:1    |
| `rouge-700`   | `papier` (et l'inverse) | 6,98:1    |
| `rouge-900`   | `rouge-50`              | 10,23:1   |

Une nouvelle association de texte doit être ajoutée à la liste du test. Le thème met aussi un contour de focus vert foncé de 3 pixels sur tous les éléments, visible au clavier sur les deux fonds (au moins 3:1, critère 1.4.11). Les polices sont celles du système : rien à télécharger, et aucune requête vers un service extérieur.

## Les composants

`ApiStatus` affiche l'état de l'API (`ok` ou `unavailable`). Le message est écrit en toutes lettres, et la couleur ne fait que l'appuyer, pour qu'une personne qui ne distingue pas le vert du rouge comprenne quand même. Il est dans une zone `role="status"`, que les lecteurs d'écran annoncent.

`SkipLink` est le lien « Aller au contenu ». Il est caché tant qu'on ne s'en sert pas, et il apparaît au premier appui sur Tab. Il mène à l'élément qui porte `id="contenu"`.

`contrastRatio` et `relativeLuminance` calculent le contraste avec la formule des WCAG 2.2. Les tests du thème s'en servent, et le back-office pourra s'en servir plus tard pour vérifier une couleur choisie par un administrateur.

## Le `package.json`

Le format JSON n'accepte pas les commentaires, alors les explications sont ici.

| Clé                | À quoi elle sert                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `type`             | `module` : les fichiers sont des modules ES.                                                                                           |
| `sideEffects`      | Seuls les fichiers CSS ont un effet à l'import. Le reste peut être retiré par le bundler s'il n'est pas utilisé.                       |
| `main`, `types`    | Pointent vers `src/index.ts` : la bibliothèque n'est pas compilée à part, Next.js la compile avec l'application (`transpilePackages`). |
| `exports`          | `.` donne les composants, `./theme.css` donne le thème.                                                                                |
| `nx.tags`          | `scope:shared` : le site et le back-office peuvent l'importer. `type:ui` : elle n'importe que du code d'interface ou le domaine.       |
| `peerDependencies` | React est fourni par l'application qui utilise la bibliothèque, pour n'avoir qu'un seul React chargé.                                  |

## Configuration TypeScript

`tsconfig.json` ne compile rien lui-même. Il pointe vers `tsconfig.lib.json` pour le code et `tsconfig.spec.json` pour les tests.

`tsconfig.lib.json` prend les fichiers `.ts` et `.tsx` de `src`, sans les tests. Il ajoute les types du navigateur (`dom`, `dom.iterable`) aux options communes, transforme le JSX avec le runtime automatique de React (`react-jsx`) et résout les modules comme un bundler (`moduleResolution: bundler`), donc les imports s'écrivent sans extension. La cible `typecheck` écrit seulement les déclarations `.d.ts` dans `dist`. Les applications en ont besoin pour leur propre vérification des types, c'est pour ça que leur `build` attend le `typecheck` de cette bibliothèque.

`tsconfig.spec.json` sert aux tests. Il ajoute les types globaux de Vitest et couvre `vitest.config.mts`, `vitest.setup.ts` et les fichiers `*.spec.ts(x)`.

## Les tests

`pnpm nx test ui` lance Vitest dans un faux navigateur (jsdom) avec React Testing Library. `vitest.setup.ts` ajoute les vérifications du DOM (`toHaveTextContent`, `toHaveFocus`...) à `expect`.
