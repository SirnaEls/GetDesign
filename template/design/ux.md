# UX : pour qui, pour faire quoi, dans quelle situation

> Rempli par `/design-ux`, après le brief et AVANT le concept et tout visuel. On ne dessine pas pour dessiner : chaque écran, chaque élément doit servir un besoin écrit ici. La partie testable (jobs, contextes, écrans, flux) est dans `ux.json`, remplie par `getdesign ux … add` et jouée sur le rendu par `getdesign ux jouer`.

## Les personnes
_Qui utilise le produit, à quel moment de sa journée, avec quelle habitude, quelle compétence, quelle limite (vue, motricité, langue, âge, fatigue). 2 ou 3 profils au plus, décrits par leur situation, pas par une fiche marketing._

## Les jobs (ce qu'elles veulent accomplir)
_« Quand <situation>, je veux <ce que j'accomplis>, pour <le progrès que j'en attends> ». Le job n° 1 d'abord. Un job ne parle jamais de l'interface._

## Les contextes d'usage
_Où est la personne, ce qui est occupé ou limité : mains (libres, une seule, occupées), yeux (sur l'écran, par coups d'œil, sur la route), attention (totale, partielle, interrompue), environnement (nuit, plein soleil, bruit, mouvement), réseau. Pour chaque contexte : ce que ça interdit et ce que ça impose._

## Ce qui coûte aujourd'hui
_Les frictions actuelles (dans l'app existante, chez les concurrents, dans la vie réelle) : étapes en trop, choix inutiles, lecture forcée, attente, peur de se tromper._

## Architecture et parcours
_Les écrans et comment on passe de l'un à l'autre. Le chemin le plus court vers le job n° 1. Ce qui est à 1 geste, à 2, ce qui peut être enfoui. Le détail des flux est dans `parcours.md` (un ## par flux) et testable dans `ux.json`._

## Hiérarchie de chaque écran clé
_Pour chaque écran : ce qu'on doit saisir en 1 seconde, l'action principale (une seule), les actions secondaires, ce qui peut disparaître._

## États
_Premier lancement, vide, chargement, erreur, hors ligne, succès, interruption (appel, notification) : ce que voit la personne et ce qu'elle peut faire._

## Accessibilité
_Taille des cibles, taille du texte, contraste, VoiceOver/TalkBack (noms des contrôles), commandes vocales, mouvement réduit, une main._

## Critères de succès
_Des phrases testables : « en conduite, reprendre l'écoute en 1 geste, sans lire ». Chacune devient un flux de `ux.json`._

## Hypothèses à vérifier
_Ce qu'on suppose sans le savoir, et comment on le vérifiera (test avec 3 personnes, données d'usage)._
