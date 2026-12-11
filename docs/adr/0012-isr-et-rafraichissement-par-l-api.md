# 0012. Le site public en ISR, rafraîchi par l'API

Statut : acceptée (décembre 2026)

## Contexte

Le site public reçoit beaucoup plus de visites que la rédaction ne publie d'articles. Rendre chaque page à chaque visite chargerait l'API et la base pour rien, et le site tomberait avec elle. À l'inverse, une page figée au moment du build montrerait encore un article dépublié. Il fallait aussi que le build marche sans l'API, qui n'est joignable ni en CI ni pendant la construction de l'image Docker.

## Décision

Les pages du site sont rendues en ISR (Incremental Static Regeneration) avec le cache de Next.js. Chaque appel à l'API porte des étiquettes (`articles`, `accueil`, `communiques`, `reglages`, `referentiels`) et une durée de vie : une minute pour l'accueil, cinq minutes pour le reste. Après chaque publication, l'API appelle `POST /api/revalidate` sur le site avec un secret partagé (`REVALIDATE_SECRET`) et la liste des contenus touchés. Le site invalide alors ces étiquettes tout de suite. La liste des contenus permis est un schéma de `@ortm/domain`, commun aux deux côtés.

L'appel part après la transaction et n'est pas attendu. Il ne fait jamais échouer une publication : si le site ne répond pas, l'API écrit un avertissement, et la durée de vie du cache prend le relais. Pendant le build seulement, une API injoignable donne une page vide, reconstruite dès que l'API répond.

## Conséquences

Une publication se voit sur le site à la visite suivante, et une panne de l'API n'empêche pas de servir les pages déjà en cache. En échange, l'API doit connaître l'adresse du site, et les deux doivent partager un secret de plus. Le cache de Next.js est propre à chaque serveur : si le site tourne un jour sur plusieurs serveurs hors de Vercel, il faudra un cache partagé (par exemple Redis, voir l'ADR 0007). Les pages qui dépendent de l'adresse (recherche, filtres) sont rendues à chaque visite, mais leurs appels à l'API passent quand même par ce cache.
