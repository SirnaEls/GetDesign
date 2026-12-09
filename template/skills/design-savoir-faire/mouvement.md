# Mouvement

Le mouvement générique : chaque section qui glisse de 20 px en fondu au scroll, `transition: all .3s ease` partout, des cartes qui montent au survol. Le mouvement de studio est rare, chorégraphié et expressif à un seul endroit.

## Où en mettre
1. Un moment orchestré (entrée de l'écran ou moment signature du concept). C'est là qu'on dépense.
2. Les réponses aux gestes de l'utilisateur : ouvrir, fermer, valider, déplacer. Elles montrent ce qui a changé.
3. Rien d'autre, sauf un détail vivant discret (un curseur, une onde, une respiration) s'il porte la signature.

## Durées (départs)
- Retour immédiat (appui, bascule, coche) : 80 à 150 ms.
- Petit changement d'état (survol, menu, infobulle) : 150 à 250 ms.
- Panneau, feuille, modale : 250 à 400 ms en entrée, 180 à 250 ms en sortie (on sort plus vite qu'on entre).
- Transition de page ou entrée orchestrée : 500 à 1200 ms au total, découpée en temps.
- Moment signature contemplatif : peut durer 2 à 4 s s'il ne bloque rien.

## Courbes
`ease` et `ease-in-out` par défaut sont le signe du gabarit. Choisis :
- Sortie franche, arrivée douce (la plus utile) : `cubic-bezier(.16, 1, .3, 1)` (expo out), `cubic-bezier(.22, 1, .36, 1)` (quint out).
- Élégante, lente à l'arrivée (éditorial, premium) : `cubic-bezier(.76, 0, .24, 1)` (quart in-out), `cubic-bezier(.65, 0, .35, 1)`.
- Mécanique, nette (technique, brutaliste) : `steps(4)`, `linear` volontaire, ou `cubic-bezier(.2, 0, 0, 1)`.
- Rebond, ressort (ludique) : `linear()` avec des points générés, par exemple `linear(0, .5 7%, 1.1 18%, .96 30%, 1.01 45%, 1)`, ou la physique de Motion (`type: "spring", stiffness: 300, damping: 24`).
- Une courbe mesurée sur un site de la banque (`bank_search … --type motion`) vaut mieux que tout ce qui précède.

## Chorégraphie
- Décalage (stagger) de 40 à 80 ms entre éléments frères, et pas plus de 6 à 8 éléments décalés : au-delà, groupe-les.
- Ordre de lecture : ce qui donne le contexte d'abord (fond, image), puis le titre, puis le détail, puis les actions.
- Varie les propriétés : l'image révèle par un masque (`clip-path: inset()`), le titre par lignes (chaque ligne monte de 100 % dans un parent `overflow: hidden`), les métadonnées en simple fondu. Tout en fondu + glissement = banal.
- Continuité spatiale : un élément qui devient un autre (vignette → plein écran) se transforme au lieu de disparaître. View Transitions API (`view-transition-name`) ou FLIP.

## Techniques
- Ne jamais animer `width`, `height`, `top`, `left` : anime `transform` et `opacity`, et `clip-path` ou `filter` avec mesure.
- Animations liées au scroll en CSS pur : `animation-timeline: view()` avec `animation-range: entry 0% cover 40%` (voir css-moderne.md). Garde-les rares.
- `@property` pour animer une variable (un angle de dégradé, un compteur, un pourcentage de progression).
- Texte : animer `font-variation-settings` (graisse, largeur) sur une fonte variable donne un mouvement typographique sans bibliothèque.
- Bibliothèques : Motion (ex Framer Motion) pour les ressorts et les layouts, GSAP pour des timelines longues, Lenis pour un défilement amorti (seulement si l'écran est contemplatif). Vérifie l'API à jour avec Context7 avant de t'en servir.

## Accessibilité
- `@media (prefers-reduced-motion: reduce)` : remplace les déplacements par des fondus courts, coupe les boucles et le défilement amorti. Ne supprime pas l'information portée par le mouvement.
- Rien qui clignote plus de 3 fois par seconde. Aucune boucle infinie qui ne s'arrête pas.

## Exemples par famille
- Minimal : un seul fondu de 600 ms sur le titre, rien d'autre ; la qualité est dans la courbe.
- Éditorial : lignes du titre révélées une à une (90 ms d'écart), image qui se dévoile par un masque vertical de 900 ms.
- Ludique : boutons qui s'écrasent à l'appui (`scale(.94)`, ressort au relâché), confettis seulement à la vraie réussite.
- Dense-technique : aucune entrée ; valeurs qui changent en clignant brièvement leur fond, compteurs qui défilent chiffre par chiffre.
- Premium sombre : lumière qui suit lentement le curseur, entrée en 1,2 s très amortie.
