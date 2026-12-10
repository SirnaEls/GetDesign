# Archétype : Atelier dense

Retenue partout : la qualité vient de la rigueur invisible (alignements, rythme, chiffres), pas d'effets.

## Tokens visuels
- Neutres calibrés (5 à 7 pas), un seul accent, réservé à l'action primaire, à la sélection et au focus.
- Filets 1 px à faible contraste plutôt que fonds de cartes ; surface-2 pour ce qui flotte.
- Rayons 3 / 6 / 8 px. Ombre seulement sur ce qui flotte (menu, popover, dialogue).
- Typo : corps 13-14 px, interlignage 1,4 à 1,5, chiffres tabulaires, mono pour identifiants et montants. 3 niveaux par écran au plus.

## Image
Rare et fonctionnelle : avatar, aperçu de fichier, capture. Jamais d'illustration d'ambiance.

## Grammaire de motion
- Réponse : 120 ms (survol, pression), 160 ms (ouverture de menu, panneau), courbe `var(--ease-out)`.
- Liste : pas d'apparition en cascade. Un ajout glisse sa ligne (hauteur + opacité, 160 ms).
- Le moment signature, s'il y en a un, est utilitaire : palette de commandes qui s'ouvre sous le curseur, ligne qui se range à sa place après tri.

## Interdits propres
Dégradés, ombres lourdes, rayons > 8 px, boucles, délais sur les actions, corps gonflé, cartes KPI identiques, cartes imbriquées.

## Critères de réussite (mesurés)
8 à 14 lignes utiles visibles en liste ; une seule couleur pleine par vue ; aucune valeur hors tokens (`getdesign lint`).
