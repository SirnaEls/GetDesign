---
name: design-research
description: Recherche de références en plusieurs passes pour chaque écran du parcours (apps comparables, écrans détaillés, mouvement, typo, images de contenu), avec extraction de patterns précis et réutilisables. À utiliser avant toute direction ou comparaison, quand le moodboard est mince, marketing ou générique, ou quand getdesign research signale des problèmes.
---

# Recherche de références

Le but n'est pas d'avoir un joli moodboard. C'est de donner aux modèles des **écrans bien faits d'apps comparables**, et pour chacun des enseignements précis qu'on peut transposer. Une page d'accueil marketing (linear.app, apple.com…) ne dit rien d'une interface : elle ne compte pas.

Tu as besoin d'un outil web ou d'un navigateur. Sans lui, dis-le et demande à l'utilisateur des captures.

## Passe 0 : état des lieux
1. Lis `design/brief.md`, `vision.md`, `parcours.md`, `cahier-des-charges.md`.
2. Lance `getdesign research`. Il liste les écrans du parcours et ce qui manque. Si les écrans détectés sont faux, ajoute `"screens": ["Accueil", "Lecteur", …]` dans `design/design.config.json`.

## Passe 1 : le plan (écris-le dans `design/research/plan.md`)
Pour le produit, liste :
- **Concurrents directs bien faits** (pas les plus connus, les mieux faits) : 3 à 5.
- **Apps d'un usage voisin** qui ont résolu les mêmes problèmes : 4 à 6. Exemple pour une app d'écoute du Coran : lecteurs de podcasts et de livres audio (Pocket Casts, Overcast, Libby, Audible), apps de méditation et de son (Endel, Oak, Calm), apps de lecture religieuse ou littéraire soignées.
- Pour **chaque écran** du parcours : la question de design qu'il pose (ex. Lecteur : « comment montrer la progression d'une récitation de 40 min sans ressembler à Spotify ? »).
- Les **thèmes transverses** : mouvement et micro-interactions, typographie (et écriture non latine si le produit en a), couleur, iconographie, images de contenu.

## Passe 2 : collecter des écrans, pas des sites
Pour chaque écran, trouve au moins 3 écrans réels d'apps différentes de ta liste. Où chercher, du plus utile au moins utile :
- **Mobbin, Screensdesign, Page Flows, Refero** : de vrais écrans d'apps en production, par type d'écran et par flux.
- **Captures de l'App Store / Google Play** de l'app, et ses pages d'aide (qui montrent souvent les écrans).
- **Dribbble, Behance** : seulement des shots d'écrans d'app précis, pas des concepts de landing page.
- Pour le mouvement : vidéos App Store, Mobbin (flows animés), Dribbble (shots animés), Rive, LottieFiles.
- Typographie : Google Fonts (spécimens), Fonts In Use, sites de fonderies.

Importe chaque écran retenu avec son contexte :
```bash
getdesign import <url> --kind screen --screen "Lecteur" --product "Pocket Casts" --verdict keep
getdesign import capture.png --url <source> --kind motion --product "Endel" --verdict keep
```
Regarde réellement chaque image importée (lis le fichier). Si ce n'est pas l'écran attendu (homepage, bannière cookies, écran de connexion), retire-la (`getdesign refs remove <id>`) et cherche mieux. Garde aussi 2 ou 3 contre-exemples clairs (`--verdict avoid`, avec `--avoid "…"`).

## Passe 3 : extraire les patterns, référence par référence
Pour chaque référence retenue, 1 à 4 patterns au format **quoi + mesures → pourquoi ça marche → comment le transposer chez nous** :
```bash
getdesign refs set <id> --pattern "Pochette 280 px centrée, titre 22 px semi-gras dessous, scrubber 2 px sans poignée au repos → l'œil va au contenu, pas aux contrôles → page récitateur : portrait 240 px, nom de la sourate en arabe 28 px au-dessus du nom latin"
```
Mauvais pattern : « sobre, un seul accent ». Bon pattern : des tailles, des espacements, une durée d'animation, une hiérarchie, une décision, et l'endroit exact où on la reprend.
Pour le mouvement, décris déclencheur → effet → durée → courbe (« tap sur lecture : le bouton se transforme en onde en 240 ms, ease-out »).

## Passe 4 : images de contenu réelles
Si le produit montre des photos, pochettes, portraits ou illustrations, récupère de vraies images pour que les propositions ne dessinent pas des initiales ou des visages en SVG :
```bash
getdesign assets add <url ou fichier> --role "photo récitateur : Mishary Alafasy" --credit "Wikimedia Commons, CC BY-SA"
```
Préfère des images libres de droits (Wikimedia Commons, site officiel avec mention) ou fournies par l'utilisateur ; note toujours la source. Pour un test interne, une image d'illustration suffit, mais dis-le.

## Passe 5 : synthèse par écran
Réécris `design/moodboard/analysis.md` **par écran** : pour chaque écran, 2 ou 3 façons différentes de le résoudre vues dans les références (avec leurs ids), pas une seule réponse moyenne. Puis les thèmes transverses (mouvement, typo, couleur), puis les tensions à arbitrer. Ne réduis pas tout à une palette unique : les modèles reçoivent les références brutes, la synthèse n'est qu'une lecture parmi d'autres.

## Fin
Relance `getdesign research` jusqu'à « ✓ Recherche suffisante ». Résume en 5 lignes ce que tu as trouvé de plus utile, puis propose `/design-compare` sur l'écran le plus important.
