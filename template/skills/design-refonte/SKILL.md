---
name: design-refonte
description: Repense le produit entier, pas son habillage : modèle mental, architecture, navigation, parcours, geste principal, puis 4 écrans clés cohérents et un prototype cliquable. À utiliser quand l'utilisateur veut « repenser l'app », « tenter autre chose », « plus Spotify / plus Endel » au niveau du produit, ou quand les directions ne diffèrent que par la couleur.
---

# Refonte : repenser le produit, pas le repeindre

Une direction change l'apparence d'un écran. Une refonte change ce que le produit EST : ce qu'on voit en ouvrant, comment on trouve, ce qui disparaît, ce qui fusionne, le geste qu'on répète cent fois. Si deux refontes ont les mêmes écrans dans le même ordre avec d'autres couleurs, ce n'est pas une refonte.

## Entrées
`design/brief.md`, `vision.md`, `concept.md` (dont « la version à battre »), `parcours.md`, `cahier-des-charges.md`, `rules.md`, `taste.md`, le moodboard et la direction actuelle (dernière version adoptée ou itérée) : on s'en écarte en connaissance de cause.
Une inspiration nommée (« esprit Endel », « esprit Spotify », « esprit Things ») donne une énergie produit : un modèle d'usage, un rapport au temps, une densité. On en tire des principes (fiche de la banque, `bank_search`), jamais leurs écrans ni leur look.

## 1. Écrire la refonte (`design/refontes/<slug>/refonte.md`)
- **L'idée produit** en une phrase.
- **Le modèle mental** : comment l'utilisateur se représente l'app (un lieu, un objet, une bibliothèque, un compagnon, un rituel…).
- **L'architecture** : la liste des écrans, et pour chacun : nouveau, fusionné, supprimé ou gardé par rapport à l'actuel. Une refonte en supprime presque toujours.
- **La navigation** : barre, gestes, un seul écran, feuilles… et pourquoi.
- **Les 3 parcours principaux réécrits** étape par étape (ouvrir et reprendre ; trouver ; le moment signature).
- **Le geste principal** et les interactions clés (`design-savoir-faire/mobile.md`, `mouvement.md`).
- **En quoi elle diffère** de la version actuelle et de la version à battre, concrètement.
- **Les risques** (ce qu'on perd, qui sera perdu).
Test avant de dessiner : décris l'ouverture de l'app et la recherche d'un contenu dans la version actuelle et dans la refonte. Si les deux récits se ressemblent, reprends l'architecture.

## 2. Rendre 4 écrans clés cohérents
Ouverture, Trouver, le cœur de l'usage (écoute, édition, lecture…) et un écran qui n'existe que dans cette refonte. Une seule lecture JSON pour les quatre (famille, thèse, structure, palette, typo, mouvement, signature). Suis `design-craft` pour l'exécution et `design-savoir-faire` (anti-slop, finitions, plus le domaine fort de la refonte). Vraies données, vraies images.
```bash
getdesign propose "Refonte <nom> : <écran>" --file /tmp/<ecran>.html --screen "<Écran>" --label "Refonte <nom> · <Écran>" --by claude --reading /tmp/refonte-<slug>.json
```

## 3. Prototype cliquable
`design/refontes/<slug>/prototype.html` : un seul fichier où les 4 écrans s'enchaînent par les vrais gestes et boutons, avec les transitions (View Transitions ou FLIP, `design-savoir-faire/css-moderne.md`). Il s'ouvre dans le Studio par `/design/refontes/<slug>/prototype.html`.

## 4. Finir et juger
Une passe de finition sur l'écran le plus faible (`getdesign iterate … --file … --by claude`), puis `getdesign critique <version>` sur l'ouverture si la clé Gemini est là.

## Présenter
Pour chaque refonte, en quelques lignes : l'idée, ce qui change dans le produit (avant → après, écran par écran), le geste principal, le moment signature, les notes du critique. Plusieurs refontes se comparent sur le produit, pas sur la couleur. Ce que l'utilisateur garde passe ensuite par `/design-iterate`, puis `design-apply` (et `parcours.md` se met à jour avec les parcours retenus).
