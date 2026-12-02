## Pourquoi

<!-- Le besoin ou le problème, en une ou deux phrases. -->

## Ce qui change

<!-- Les changements visibles, sans tout lister fichier par fichier. -->

## Comment vérifier

<!-- Les commandes ou les étapes pour tester soi-même. -->

```bash
pnpm affected
```

## Avant de demander une relecture

- [ ] La CI est verte.
- [ ] Les nouvelles règles ont des tests (cas normal et cas refusé).
- [ ] Si l'API a changé : `pnpm contract` relancé et fichiers de `apps/api/contract` validés.
- [ ] Si la base a changé : une migration est incluse.
- [ ] Le code est commenté en français et la documentation est à jour.
- [ ] Aucun secret dans le code, les tests ou les journaux.
