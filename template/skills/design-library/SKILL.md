---
name: design-library
description: Gère les familles de design (minimal, éditorial, brutaliste…, et celles de l'utilisateur), la bibliothèque de références validées partagée entre projets, et le goût appris sur le projet. À utiliser quand l'utilisateur veut réutiliser des références d'un autre projet, créer ou préciser un type de design, ranger une proposition qu'il aime, ou comprendre ce que l'outil a retenu de ses choix.
---

# Familles, bibliothèque et goût

À ne pas confondre avec la **banque de design** (`~/.getdesign/bank`, `getdesign bank`, serveur MCP `getdesign`) : la banque garde la matière brute de `/design-research` (sites scrapés et éléments mesurés) ; la bibliothèque garde des familles et des propositions validées.

Le design est subjectif : getdesign ne pousse pas un style unique. Il connaît plusieurs **familles de design**, chacune avec ses principes, ses signatures possibles et ses pièges. Les lectures de `design-compare` choisissent librement leur famille ; ses règles servent ensuite de garde-fous pendant le rendu.

## Familles
```bash
getdesign library                              # familles + références de chacune
getdesign library family "Rétro-futuriste" --resume "chrome et néons des années 80"
```
La commande `family` crée `~/.getdesign/library/families/<id>.md` : complète-le avec l'utilisateur (`## Principes`, `## Signatures possibles`, `## Pièges`). Même id qu'une famille livrée = elle la remplace pour ses projets. Les règles d'une famille ne s'appliquent qu'aux propositions de cette famille, jamais au projet entier.

## Bibliothèque (partagée entre projets)
```bash
getdesign library save <version> gemini-2.html [--family editorial]   # proposition gardée (capture + lecture)
getdesign library add <id-ref> --family brutaliste                  # référence du moodboard
getdesign library use --family editorial [--screen "Lecteur"]       # copie dans le moodboard de ce projet
getdesign library remove <id>
```
Range par famille et par écran. N'y mets que ce que l'utilisateur a validé.

## Goût (propre à ce projet)
- `design/taste.md` est dérivé des Garder / Rejeter du Studio et de leurs raisons, par famille. `getdesign taste` l'affiche.
- Il ne passe pas d'un projet à l'autre (choix de l'utilisateur). Ce qui doit voyager passe par la bibliothèque.
- Indicatif : dans une famille donnée, respecte ses refus ; ne t'en sers pas pour choisir une famille par défaut. Une lecture par comparaison l'ignore volontairement pour explorer.
- Si l'utilisateur te donne une raison dans le chat, inscris-la dans le Studio (champ « Pourquoi ») plutôt que dans `rules.md`, sauf si c'est une règle durable pour tout le projet.
