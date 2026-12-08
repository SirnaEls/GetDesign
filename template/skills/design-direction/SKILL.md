---
name: design-direction
description: Transforme le brief et le moodboard en direction artistique et en tokens (couleurs, typo, espacements, rayons, ombres) dans design/tokens.json. À utiliser pour créer ou faire évoluer la DA, la palette, la typographie ou le logo.
---

# Direction artistique et tokens

## Étapes
1. Lis `brief.md`, `vision.md`, `moodboard/analysis.md`, `refs.json` et `rules.md`.
2. Propose **2 ou 3 directions distinctes** (pas des variations), chacune en 5 lignes : nom, parti pris, **structure** (layout de l'écran clé, densité, composant signature : grille d'avatars, hero + liste, liste dense…), palette (5 à 7 couleurs hex avec rôle), typo (familles Google Fonts ou système), forme (rayons, ombres). Rattache chaque direction à 1 ou 2 références **nommées** du moodboard dont elle reprend les patterns `keep`.
   - Deux directions qui ne diffèrent que par la palette ou la police sont **une seule** direction : l'utilisateur le voit tout de suite et se sent ignoré. Fais varier d'abord la structure, ensuite les couleurs.
   - Si l'utilisateur veut voir plutôt que lire, lance `/design-compare` une fois par direction, l'une après l'autre, avec `--label "Direction X"`. Chaque demande décrit **sa propre** structure et cite ses références du moodboard par leur titre (« liste façon Overcast », « grille d'avatars façon Apple Music ») ; n'impose jamais le même layout à toutes les directions.
3. Quand une direction est choisie :
   - Mets à jour `design/tokens.json` (garde les noms de tokens existants, l'app en dépend ; ajoute plutôt que renommer). Ajoute le thème sombre sous `$themes.dark` si pertinent.
   - Mets à jour `design.config.json` → `fonts` (familles Google Fonts et graisses).
   - Écris la direction dans `vision.md` → "Direction retenue".
   - Ajoute les règles propres au projet dans `rules.md` → "Règles du projet".
   - Lance `getdesign tokens` (ou laisse le Studio le faire) pour régénérer `design/build/`.
4. Vérifie les contrastes : texte `fg` et `muted` sur `bg` et `surface`, `accent-fg` sur `accent` (AA : 4.5:1). Le Studio les affiche dans l'onglet Couleurs.
5. Logo : si demandé, produis des propositions SVG simples dans `design/brand/` (`logo.svg`, `logo-mark.svg`), uniquement avec les couleurs des tokens.

## Règles
- Une palette retenue a des rôles, pas juste des couleurs : fond, surface, texte, texte secondaire, bordure, accent, états.
- Pas plus de 2 familles de polices (+ une mono si l'app affiche des données).
- Évite les choix par défaut : chaque token doit pouvoir être justifié par la vision ou une référence.
