---
name: design-review
description: Revue design anti-slop d'une interface (code, capture ou URL locale) par rapport à la vision et aux règles du projet. À utiliser quand l'utilisateur demande un avis sur le design, après une implémentation d'UI, ou quand quelque chose "fait IA".
---

# Revue design anti-slop

## Entrées
Code des composants/pages, capture d'écran, ou page qui tourne en local (utilise un navigateur si tu en as un pour la voir réellement, en desktop et mobile).

## Savoir-faire à charger
`design-savoir-faire/anti-slop.md` et `finitions.md` toujours ; le fichier du domaine le plus faible ensuite. Pour l'accessibilité ou la performance en profondeur, les skills `externes/` (accessibility, web-design-guidelines, core-web-vitals) et les MCP `playwright` ou `chrome-devtools` s'ils sont installés. Vérifie les contrastes avec `color_check` plutôt qu'à l'œil.

## Grille (note chaque axe sur 5, avec la preuve)
0. **Besoins (avant tout le reste)** : `getdesign ux jouer` sur le rendu. Chaque flux de `ux.json` passe-t-il dans son budget de gestes et les seuils de son contexte ? Puis parcours cognitif du job n° 1, étape par étape (sait-on quoi faire, voit-on l'action, comprend-on que ça a marché, peut-on revenir ?). Un défaut ici passe avant tous les autres axes (voir `/design-ux`, « Audit »).
1. **Fidélité à la vision** : est-ce qu'on reconnaît les 3 mots de `vision.md` ? Est-ce que ça pourrait être n'importe quel SaaS ?
2. **Tokens** : valeurs en dur (hex, px hors échelle, polices) ? Liste-les avec fichier:ligne.
3. **Hiérarchie** : un seul point focal par écran, 3 niveaux de texte max, action principale évidente.
4. **Rythme et alignements** : espacements sur l'échelle, alignements cohérents, densité adaptée à l'usage.
5. **Anti-slop** : passe chaque point de la liste "Anti-slop" de `rules.md` et de `anti-slop.md`, et cite ceux qui sont présents sans que la direction les appelle.
6. **Copy** : spécifique, utile, dans le ton ; pas de formule marketing creuse.
7. **États et accessibilité** : états manquants, focus visible, contrastes AA, tailles de cible ≥ 40px, sémantique.

## Sortie
- Un verdict en une phrase.
- Les 3 à 7 corrections les plus impactantes, chacune avec l'avant/après concret (code ou description précise).
- Applique les corrections si l'utilisateur l'a demandé ou si elles sont mécaniques (tokens en dur).
- Si un défaut revient souvent, propose une nouvelle règle pour `rules.md`.
