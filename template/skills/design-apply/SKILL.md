---
name: design-apply
description: Applique le design system du projet pendant le développement de features. À utiliser AVANT d'écrire ou modifier toute interface (page, composant, formulaire, email, état vide) dans l'app.
---

# Appliquer le design system en développant

## Avant de coder
1. Lis `design/rules.md` (règles du projet en premier), `design/vision.md` → "Direction retenue", le parcours concerné dans `design/parcours.md`, et `getdesign ux` : à quel job répond la feature, dans quel contexte d'usage (seuils de cibles, de texte, saisie), avec quel budget de gestes. Une feature qui ne sert aucun job écrit : demande lequel, ou ajoute-le (`getdesign ux job add`) avec son flux.
2. Regarde les tokens disponibles (`design/build/tokens.json`), les primitifs de l'archétype actif s'il y en a un (`design/archetype/primitives.html` + ses interdits dans `pack.md` ; `getdesign pack` les résume) et les composants de référence (`design/components/`, puis ceux déjà présents dans le code de l'app). Réutilise avant de créer : un composant absent se dérive des primitifs (mêmes tokens, mêmes rayons, même rythme). Relis-les à chaque nouvel écran : c'est quand le code métier s'accumule que les réflexes génériques reviennent.
3. Si une version a été retenue pour cet écran dans `design/versions/*/meta.json` (`adopted`), pars de ce fichier et des commentaires `feedback`.

## En codant
- Styles uniquement via les tokens : `var(--color-…)`, `var(--spacing-…)`, etc., ou les classes Tailwind générées depuis `design/build/tailwind.css` (`bg-surface`, `text-muted`, `font-display`, `rounded-md`…). Aucune valeur hex, px arbitraire ou police en dur.
- Un besoin non couvert : ajoute le token dans `design/tokens.json` et dis-le, plutôt que de contourner.
- Implémente tous les états : vide, chargement, erreur, rempli ; hover, focus visible, désactivé.
- Copy réelle et spécifique, dans le ton défini dans `vision.md`.
- Images de contenu : pars de `design/assets/` (voir `assets.json` pour le rôle et le crédit de chaque image) plutôt que de dessiner des placeholders.
- Savoir-faire : quand tu dois inventer un détail que la version adoptée ne montre pas (un état vide, une feuille mobile, une transition, une icône), lis le fichier utile de `design-savoir-faire` (`mobile.md`, `mouvement.md`, `finitions.md`…) et cherche l'icône avec `icons_search` dans le jeu déjà utilisé. Vérifie l'API d'une bibliothèque d'animation avec `context7` avant de l'écrire.
- Mouvement : reprends les micro-interactions de la version adoptée (`meta.json` → `readings` → `mouvement`) et les patterns `motion` du moodboard, avec `prefers-reduced-motion`.

## Après
- Si l'app tourne en local, `getdesign ux jouer <url ou fichier>` sur les flux touchés, puis passe la checklist de `design-review` sur ce que tu viens d'écrire et corrige avant de rendre la main.
- Si tu as créé un composant réutilisable, ajoute une démo HTML dans `design/components/<nom>.html` (lien `/tokens.css`) pour qu'il apparaisse dans le Studio.
- Si l'utilisateur a exprimé une préférence durable ("jamais de modale pour ça"), ajoute-la dans `rules.md` → "Règles du projet".
