# 0013. Les lecteurs audio et vidéo du site public

Statut : acceptée (décembre 2026)

## Contexte

Le site public doit lire trois sortes de sources : les vidéos YouTube (journaux, directs, replays), les flux HLS des chaînes et les sons des radios et des émissions. Beaucoup de visiteurs du Mali sont sur un téléphone avec un forfait limité. Un lecteur qui démarre seul, ou qui télécharge un flux sans qu'on le lui demande, coûte de l'argent à la personne. Le son qui part tout seul gêne aussi les personnes qui utilisent un lecteur d'écran (critère WCAG 1.4.2). Enfin, hls.js pèse 180 Ko compressés, alors que la plupart des pages n'en ont pas besoin.

## Décision

On garde trois lecteurs simples, sans bibliothèque de lecteur complète. YouTube passe par `youtube-nocookie.com`, avec `autoplay=0` et sans la permission `autoplay` dans l'attribut `allow`. Un flux HLS passe par hls.js, importé avec `import()` seulement quand le navigateur ne sait pas lire le HLS tout seul, et créé avec `autoStartLoad: false` pour ne rien télécharger avant le premier appui sur lecture. Un son passe par la balise `<audio>` du navigateur, avec `preload="none"`.

Rien ne démarre seul, nulle part. L'en-tête `Permissions-Policy` du site contient `autoplay=()`, ce qui l'interdit aussi aux lecteurs intégrés. Dans les listes, le lecteur n'est mis dans la page qu'au clic sur l'image du journal ou de l'épisode. Une panne du flux affiche « Flux indisponible », avec « Réessayer » et un lien vers les replays. Quand le lecteur quitte la page, il est arrêté et sa connexion fermée.

## Conséquences

Une page sans flux HLS ne télécharge jamais hls.js, et une page de journaux ne charge pas un lecteur YouTube par journal. Le visiteur doit toujours cliquer pour lancer la lecture, ce qui est voulu. En échange, l'apparence des lecteurs n'est pas la même partout : YouTube garde la sienne, et le son et le HLS gardent celle du navigateur. Si l'ORTM veut un jour un lecteur unique à ses couleurs, il faudra une bibliothèque de lecteur, à charger elle aussi à la demande.
