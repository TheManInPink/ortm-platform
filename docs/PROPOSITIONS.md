# Propositions et questions ouvertes

Le cahier des charges nous laissait la liberté d'ajouter ou de modifier des éléments. Ce document garde la trace de ce qu'on a changé et de ce qui attend encore une réponse de l'ORTM.

## Ce qui a été décidé

Les résultats du BAC et du DEF et les CV des agents ne seront pas publiés. Ces documents contenaient des données personnelles, souvent de mineurs, et ils ont été retirés du projet (voir l'ADR 0009).

Le dépôt GitHub est public, pour que les pull requests soient visibles. Une petite précision au passage : les pull requests marchent aussi dans un dépôt privé. Le choix du public reste valable, il faut juste se souvenir que tout ce qui est poussé devient visible de tous.

Les logos officiels en SVG ne sont pas disponibles. On a donc dessiné des versions provisoires dans `images/logos`.

## Ce qui attend une réponse

Il reste quelques points qu'on ne peut pas trancher seuls.

Pour les directs, il faudra le compte Google qui possède la chaîne YouTube de l'ORTM. En attendant, on peut tout tester avec un compte personnel (voir `docs/runbooks/essai-youtube.md`).

L'adresse officielle de l'ORTM sur X (Twitter) n'est pas connue, le champ reste vide.

On ne sait pas sur quelle chaîne passent Performance, Mondial Sports, Farikolo Niènadjè et Sports et Musique. On les a mises sur ORTM 1 en attendant, c'est modifiable dans l'administration.

L'historique de connexion est gardé 365 jours. C'est une valeur par défaut à faire valider.

Aujourd'hui, un éditeur peut approuver un article mais pas le publier. Si l'ORTM veut que certains éditeurs publient, il suffit de leur donner la permission `article:publish`.

Enfin, les adresses des flux continus (HLS ou audio) des chaînes et des radios ne sont pas connues. Les champs existent et se remplissent dans l'administration.

Pour les alertes et les sauvegardes (étape 8), l'ORTM doit décider trois choses : qui reçoit les courriels d'alerte, chez qui louer la petite machine d'Uptime Kuma (il ne faut pas que ce soit l'hébergeur de l'API), et qui garde les deux exemplaires de la clé privée des sauvegardes. Sans cette clé, les sauvegardes sont illisibles.

Les sauvegardes sont gardées 35 jours et les erreurs 30 jours. Ce sont des valeurs par défaut à faire valider.

## Ce qu'on a changé par rapport au cahier des charges

Le document initial contenait deux versions du cycle éditorial. On les a fusionnées en une seule : brouillon, relecture, correction ou approbation, publication immédiate ou planifiée, puis archivage.

Le Super-Admin ne modifie jamais le code depuis l'interface. Le texte d'origine le prévoyait à un endroit et l'interdisait à un autre. On a retenu l'interdiction : le code ne change que par Git, une pull request et la CI.

Un passage parlait de voyages, de destinations et d'activités. C'était visiblement un reste d'un autre projet. Il est remplacé par le contrôle d'accès sur les articles, les médias, les directs et les documents.

La catégorie « Malii » est un doublon de « Mali ». On ne l'a pas reprise. La « bibliographie » des anciens directeurs est en fait une biographie, d'où le type `BIOGRAPHIE_DG`.

PythonAnywhere était cité comme hébergeur possible, mais il ne fait pas tourner Node.js. On a préparé Render à la place.

Côté technique, Auth.js est remplacé par une authentification dans l'API (sa version 5 est encore en bêta), bcrypt par Argon2id, Cloudinary par un stockage S3 libre de fournisseur, Jest par Vitest, et Redis est reporté. Chaque choix est expliqué dans `docs/adr`.

## Les directs YouTube : ce qu'il faut savoir

Le site crée le direct, donne la clé à l'opérateur pour son encodeur (OBS, vMix), puis démarre et termine la diffusion. Filmer directement depuis le navigateur n'est pas possible : YouTube ne reçoit pas le flux d'une webcam web. Si l'ORTM y tient, il faudra une passerelle comme MediaMTX sur un serveur dédié.

YouTube n'archive pas les directs de plus de 12 heures. La plateforme prévient la régie à 11 h 30. Pour les chaînes qui diffusent 24 heures sur 24, il faut un flux HLS, pas ce module.

Avant d'ouvrir le service, il faudra aussi passer l'application Google en production (sinon le jeton expire au bout de 7 jours) et vérifier que la chaîne a le droit d'intégrer ses directs sur un site externe.

## Pour la suite

Plusieurs améliorations seraient utiles une fois les fronts faits : des notifications internes, l'envoi des cartes de sources à GlitchTip (pour lire le vrai code dans les erreurs du navigateur), une copie des fichiers du stockage S3, et des statistiques d'audience sans traceur. Elles sont toutes dans la [feuille de route](FEUILLE-DE-ROUTE.md).
