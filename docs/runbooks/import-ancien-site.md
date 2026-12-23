# Importer les articles de l'ancien site ortm.ml

Ce guide explique comment reprendre les articles de l'ancien site dans la nouvelle plateforme, sans casser les liens déjà partagés. Chaque ancien article devient un article publié, à sa date d'origine, et son ancienne adresse redirige (301) vers la nouvelle.

L'ancien site refuse les lectures automatiques et son outil de gestion n'est pas documenté. Le script ne va donc pas lire les pages de ortm.ml : il lit un **fichier d'export JSON**, que l'équipe technique de l'ORTM produit depuis la base de l'ancien site. Le format est simple et ne dépend d'aucun logiciel.

## 1. Le fichier d'export

Un seul fichier JSON, avec deux listes :

```json
{
  "articles": [
    {
      "url": "https://www.ortm.ml/2024/05/12/fete-du-fleuve/",
      "title": "Fête du fleuve à Ségou",
      "publishedAt": "2024-05-12T10:00:00Z",
      "html": "<p>Le texte de l'article, en HTML.</p>",
      "excerpt": "Chapeau facultatif",
      "categories": ["Culture"],
      "region": "Ségou",
      "byline": "Signature facultative",
      "image": {
        "url": "https://www.ortm.ml/wp-content/uploads/2024/05/pirogues.jpg",
        "alt": "Pirogues sur le fleuve",
        "credit": "ORTM"
      }
    }
  ],
  "redirects": [{ "from": "/category/culture/", "to": "/categories/culture" }]
}
```

Les règles de chaque champ :

| Champ                   | Obligatoire | Remarque                                                                                                        |
| ----------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `url`                   | oui         | Adresse complète ou chemin seul (`/2024/05/...`). Elle devient la redirection 301.                              |
| `title`                 | oui         | Coupé à 180 caractères (un avertissement le signale).                                                           |
| `publishedAt`           | oui         | Date ISO 8601 avec fuseau (`Z` ou `+00:00`).                                                                    |
| `html`                  | non         | Assaini comme une saisie du back-office : scripts, styles et attributs inconnus sont retirés.                   |
| `excerpt`               | non         | Sinon, les 400 premiers caractères du texte.                                                                    |
| `categories`, `region`  | non         | Nom ou identifiant d'URL d'une rubrique ou d'une région existante. Les inconnues sont signalées, jamais créées. |
| `image`                 | non         | Téléchargée depuis `ortm.ml` (ou un domaine donné par `--domaine-images`), 8 Mo au plus.                        |
| `redirects[].from`/`to` | oui         | Redirections en plus (pages de rubrique, pages fixes). `to` est une page du nouveau site.                       |

Une adresse de la forme `/?p=1234` ne peut pas être reprise : c'est l'accueil du nouveau site. Il faut donner l'adresse lisible de l'article (son « permalien »).

## 2. Essai à blanc avec --dry-run

Toujours commencer par là, sur une copie de la base de production si possible :

```bash
pnpm import:ancien-site --source export.json --dry-run
```

Le script affiche, pour chaque article, ce qu'il ferait (`[à créer]`), ce qu'il saute (`[ignoré]`, déjà importé) et les erreurs (`[erreur]`). Il ne télécharge aucune image et n'écrit rien. À la fin, un bilan donne les nombres d'articles et de redirections.

Les problèmes vont dans un **journal des erreurs** au format JSON Lines, une ligne par problème, par défaut dans `.local/import/journal-<date>.jsonl` (dossier ignoré par Git) :

```json
{
  "date": "2026-12-14T07:12:02.713Z",
  "niveau": "avertissement",
  "element": "/2024/05/12/fete-du-fleuve/",
  "etape": "rubrique",
  "message": "Rubrique inconnue : Rubrique disparue"
}
```

Un **avertissement** n'empêche pas l'import (rubrique inconnue, image manquante, titre coupé). Une **erreur** empêche l'import de l'élément (champ manquant, adresse déjà prise par le nouveau site). Le script se termine avec le code 1 s'il y a au moins une erreur, ce qui permet de l'enchaîner dans un autre script.

Pour essayer sur quelques articles seulement : `--limite 20`.

## 3. Import réel

Il faut un compte auteur pour les articles importés, par exemple un compte « Rédaction ORTM » créé dans le back-office :

```bash
pnpm import:ancien-site --source export.json --auteur redaction
```

Pour chaque article, dans une seule transaction : l'article publié, sa première version, la redirection 301 et une ligne `article.importer` dans le journal d'audit. Les illustrations passent par le même traitement qu'un téléversement (réduction à 2048 pixels, position GPS effacée). À la fin, le site public est prévenu une fois pour rafraîchir ses listes.

Options utiles :

- `--sans-images` : n'importe pas les illustrations (plus rapide, pour un premier passage).
- `--domaine-images cdn.ortm.ml` : autorise un autre domaine pour les images (option répétable). Le script refuse toute autre adresse, et une redirection vers un autre domaine.
- `--journal chemin.jsonl` : choisit le fichier du journal.

## 4. Relancer après correction

On peut relancer l'import autant de fois que nécessaire : une ancienne adresse déjà redirigée est sautée (`[ignoré]`). On corrige donc le fichier d'export à partir du journal, puis on relance la même commande. Rien n'est créé en double.

## 5. Vérifier

- Dans le back-office, page **Redirections** : chaque ancienne adresse et sa destination.
- Sur le site, ouvrir quelques anciennes adresses : elles doivent mener au bon article.
- Page **Journal d'audit**, famille « Articles » : les lignes `article.importer`.

Pour annuler un import d'essai, le plus simple est de restaurer la sauvegarde prise avant (voir [sauvegarde-restauration.md](sauvegarde-restauration.md)).
