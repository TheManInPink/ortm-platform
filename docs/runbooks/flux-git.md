# Travailler avec Git et les pull requests

On ne pousse jamais directement sur `main`. Chaque changement passe par une branche, une pull request et une CI verte.

## Nommer les branches

Le préfixe dit de quoi il s'agit : `feat/` pour une fonctionnalité, `fix/` pour une correction, `docs/` pour la documentation, `ci/` pour l'intégration continue, `chore/` pour l'entretien. Exemple : `feat/admin-editeur-article`.

## Le cycle habituel

```bash
git switch main && git pull
git switch -c feat/ma-fonctionnalite
# ... travail, commits réguliers ...
pnpm affected          # ce que la CI va vérifier, en plus rapide
git push -u origin feat/ma-fonctionnalite
gh pr create --base main
```

La CI GitHub vérifie la mise en forme, le lint, les types, les tests unitaires, les tests de bout en bout sur PostgreSQL, la dérive du schéma, les contrats d'API et les vulnérabilités connues.

## Remplir la pull request

Le modèle `.github/pull_request_template.md` s'affiche à chaque nouvelle pull request : pourquoi, ce qui change, comment vérifier, et une petite liste de contrôle. Une fois la PR ouverte, on ajoute un commentaire (« Add a comment ») qui guide la relecture : par quels fichiers commencer, ce qui a été vérifié et comment, et l'ordre de fusion si plusieurs PR dépendent les unes des autres.

## Messages de commit

On écrit le message en français, au présent, avec le type devant : `feat(api): ajoute le tri des articles`. Un commit regroupe un seul changement cohérent.

## Pull requests empilées

Quand une branche dépend d'une autre qui n'est pas encore fusionnée, on ouvre la PR avec l'autre branche comme base (`gh pr create --base feat/autre-branche`). Quand la première est fusionnée, GitHub change la base de la seconde tout seul. C'est le cas des PR #1 à #4 de ce dépôt : on les fusionne dans l'ordre.

## Protéger main

Dans GitHub, Settings, Branches : ajouter une règle sur `main` qui exige une pull request et le passage du job `verification` de la CI. Personne ne peut alors pousser du code non vérifié.
