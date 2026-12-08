---
name: design-review
description: Revue design anti-slop d'une interface (code, capture ou URL locale) par rapport à la vision et aux règles du projet. À utiliser quand l'utilisateur demande un avis sur le design, après une implémentation d'UI, ou quand quelque chose "fait IA".
---

# Revue design anti-slop

## Entrées
Code des composants/pages, capture d'écran, ou page qui tourne en local (utilise un navigateur si tu en as un pour la voir réellement, en desktop et mobile).

## Grille (note chaque axe sur 5, avec la preuve)
1. **Fidélité à la vision** : est-ce qu'on reconnaît les 3 mots de `vision.md` ? Est-ce que ça pourrait être n'importe quel SaaS ?
2. **Tokens** : valeurs en dur (hex, px hors échelle, polices) ? Liste-les avec fichier:ligne.
3. **Hiérarchie** : un seul point focal par écran, 3 niveaux de texte max, action principale évidente.
4. **Rythme et alignements** : espacements sur l'échelle, alignements cohérents, densité adaptée à l'usage.
5. **Anti-slop** : passe chaque point de la liste "Anti-slop" de `rules.md` et cite ceux qui sont présents.
6. **Copy** : spécifique, utile, dans le ton ; pas de formule marketing creuse.
7. **États et accessibilité** : états manquants, focus visible, contrastes AA, tailles de cible ≥ 40px, sémantique.

## Sortie
- Un verdict en une phrase.
- Les 3 à 7 corrections les plus impactantes, chacune avec l'avant/après concret (code ou description précise).
- Applique les corrections si l'utilisateur l'a demandé ou si elles sont mécaniques (tokens en dur).
- Si un défaut revient souvent, propose une nouvelle règle pour `rules.md`.
