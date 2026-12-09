# CSS moderne

Beaucoup de rendus générés restent sages parce qu'ils ignorent ce que le CSS sait faire aujourd'hui sans bibliothèque. Tout ce qui suit fonctionne dans les navigateurs récents (Chrome, Safari, Firefox fin 2026) ; prévois un repli simple quand c'est marqué « récent ».

## Mise en page
- `display: grid` + `subgrid` : les cartes d'une rangée alignent leurs titres et leurs pieds entre elles.
- Container queries : `container-type: inline-size` sur le parent, `@container (min-width: 420px) { … }` sur l'enfant ; unités `cqi` pour une typo qui suit la taille du conteneur.
- `:has()` : un parent qui réagit à son contenu (`.carte:has(img)`, `form:has(:invalid)`, `body:has(dialog[open])`).
- `aspect-ratio`, `inset`, `place-items`, `gap` partout ; propriétés logiques (`margin-inline`, `padding-block`) pour le RTL.
- `scroll-snap-type` et `scroll-padding` pour des carrousels et des écrans plein cadre sans JS.
- `position: sticky` sur des en-têtes de section, des légendes, une image qui reste pendant que le texte défile.

## Couleur
- `oklch()` pour définir, `color-mix(in oklch, var(--color-accent) 20%, transparent)` pour dériver (survols, fonds teintés) sans nouveau token.
- Couleur relative (récent) : `oklch(from var(--color-accent) calc(l + .1) c h)` pour éclaircir une couleur.
- `light-dark(#fff, #111)` avec `color-scheme: light dark`.

## Typographie
- `text-wrap: balance` (titres) et `text-wrap: pretty` (paragraphes).
- `font-variation-settings` et `font-optical-sizing`, `font-variant-numeric`, `font-feature-settings: "ss01"` pour les alternates d'une fonte.
- `initial-letter: 3` pour une lettrine (Safari et Chrome récents).
- `text-box: trim-both cap alphabetic` (récent) : supprime l'espace au-dessus des capitales et sous la ligne de base, pour aligner un texte au pixel sur une image ou un bouton.

## Mouvement
- Animations liées au scroll : `animation-timeline: view()` (élément qui entre) ou `scroll()` (progression de la page), `animation-range: entry 10% cover 30%`. Repli : l'état final sans animation.
- View Transitions : `document.startViewTransition(() => majDuDom())` et `view-transition-name: hero` sur l'élément partagé ; entre pages d'un même site : `@view-transition { navigation: auto; }`.
- `@starting-style` : animer l'apparition d'un élément (popover, dialog) depuis `display: none`, avec `transition-behavior: allow-discrete`.
- `@property --angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }` pour animer un dégradé conique, une jauge, un compteur.
- `linear()` pour des ressorts et des rebonds en pure CSS.

## Composants natifs
- `<dialog>` et l'attribut `popover` : modales, menus, infobulles accessibles sans JS, `::backdrop` stylable.
- Ancrage (récent) : `anchor-name` / `position-anchor` / `position-area` pour placer une infobulle contre son déclencheur.
- `<details name="groupe">` : un accordéon exclusif sans JS ; `::details-content` pour l'animer.
- `field-sizing: content` (récent) : un champ texte qui grandit avec son contenu.
- `accent-color`, `appearance: none` pour habiller les contrôles sans les réécrire.

## Matière
- Grain : un SVG inline `<filter><feTurbulence type="fractalNoise" baseFrequency=".8"/></filter>` en fond, opacité 3 à 6 %.
- `mask-image` avec un dégradé pour fondre un bord d'image ou une liste qui défile.
- `backdrop-filter` une fois, là où un contenu passe vraiment dessous (barre fixe), pas en décor.
- `mix-blend-mode` et `background-blend-mode` pour les duotones et les textes qui réagissent à l'image.
- `clip-path: polygon()` ou `path()` pour des formes non rectangulaires, animables.

## Hygiène
- Spécificité basse et prévisible : `:where()` pour les styles de base, des classes simples pour les composants, `@layer reset, tokens, base, composants, utilitaires` pour ordonner.
- Pas de `!important`, pas de `transition: all`.
- `@media (hover: hover)` autour des effets de survol, `(pointer: coarse)` pour agrandir les cibles tactiles.
