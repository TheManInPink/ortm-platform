# 0016. Images préparées avec sharp, documents analysés par ClamAV

Statut : acceptée (décembre 2026)

## Contexte

Les journalistes envoient des photos prises au téléphone. Elles pèsent souvent plusieurs mégaoctets et contiennent des métadonnées EXIF, dont la position GPS de la prise de vue : la publier peut mettre en danger une source ou un reporter. Les documents (PDF, tableurs) viennent aussi de l'extérieur (prestataires, appels d'offres) et peuvent contenir un logiciel malveillant que le site redistribuerait.

## Décision

Toute image téléversée passe par sharp avant d'être enregistrée : orientation appliquée, réduction à 2048 pixels au plus sur le grand côté, réencodage dans le même format, et aucune métadonnée gardée (ni EXIF, ni XMP, ni IPTC). Un fichier illisible ou trop grand (plus de 50 millions de pixels) est refusé.

Les autres fichiers sont analysés par ClamAV, par le protocole INSTREAM du démon clamd : aucun fichier temporaire, et clamd peut tourner sur une autre machine. L'analyse passe par la file de tâches. Tant qu'elle n'est pas finie, le fichier ne peut ni être publié, ni être ouvert par lien signé. Un fichier infecté est retiré du stockage et noté dans le journal d'audit. ClamAV est obligatoire en production (`ANTIVIRUS_DRIVER=clamav`).

## Conséquences

Les photos publiées sont plus légères et ne révèlent plus d'où elles viennent. Le réencodage ajoute environ une seconde au téléversement d'une grande photo. Un document est publié quelques secondes après son téléversement, le temps de l'analyse. ClamAV demande environ 1 Go de mémoire pour ses signatures, ce qui exclut l'offre gratuite de Render : il faudra un petit serveur ou un service payant en production. Les images ne passent pas par ClamAV : elles sont décodées puis réécrites par sharp, ce qui ne laisse rien passer d'autre que des pixels.
