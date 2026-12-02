# 0008. Les directs passent par YouTube

Statut : acceptée (décembre 2026)

## Contexte

L'ORTM veut lancer des directs depuis le site et les retrouver ensuite.

## Décision

Le site crée le direct chez YouTube, remet la clé à l'opérateur pour son encodeur (OBS, vMix), puis démarre et termine la diffusion. Le direct et son replay sont une seule fiche, à une seule adresse.

## Conséquences

YouTube ne reçoit pas le flux d'une webcam de navigateur, et il n'archive pas les directs de plus de 12 heures. On alerte la régie à 11 h 30. La clé de diffusion n'est jamais enregistrée chez nous.
