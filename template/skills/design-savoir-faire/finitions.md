# Finitions premium

Ce qui sépare un rendu « propre » d'un rendu de studio, ce sont trente petites décisions que personne ne remarque une par une. À passer en revue à chaque passe de finition, sur la capture.

## Alignements optiques
- Un texte aligné à gauche sous une icône ou une image doit sembler aligné, pas l'être mathématiquement : les lettres rondes (O, C) et les grandes tailles débordent de quelques pixels. Corrige à la main (`margin-inline-start: -.04em` sur un grand titre).
- Une icône triangle (lecture) se décale de 1 à 2 px vers la droite pour paraître centrée dans son cercle.
- Icônes et texte voisins : centre optique, pas centre de boîte ; même épaisseur de trait que la graisse du texte (trait 1,5 px avec un texte regular, 2 px avec un medium).
- Rayons imbriqués : rayon intérieur = rayon extérieur moins l'espace entre les deux. Sinon les coins paraissent faux.

## Profondeur et bords
- Ombres en plusieurs couches, teintées de la couleur du fond, jamais `rgba(0,0,0,.1)` partout : `0 1px 1px oklch(20% .02 H / .06), 0 4px 8px oklch(20% .02 H / .06), 0 16px 32px oklch(20% .02 H / .08)`.
- Une seule technique de séparation par élément : un filet OU un fond OU une ombre.
- Filets fins à 1 px avec une opacité faible (8 à 12 %) ; sur écran Retina, un filet à 0,5 px (`scale` ou `border-width: .5px`) fait très fin et très soigné.
- Bord intérieur clair en haut d'une surface sombre (`inset 0 1px 0 rgb(255 255 255 / .06)`) : elle semble éclairée.

## États complets
- Chaque élément interactif : défaut, survol, appui, focus visible (anneau de 2 px décalé de 2 px, couleur d'accent, avec `:focus-visible`), désactivé, chargement.
- Le focus se voit sur tous les fonds. On ne le supprime jamais.
- Sélection de texte aux couleurs de la palette (`::selection`), curseur adapté (`cursor: pointer` seulement sur ce qui agit).
- `accent-color` pour les contrôles natifs, `caret-color` dans les champs.

## Typographie de détail
- Vraies apostrophes et guillemets, espaces insécables (nombre et unité, avant les ponctuations hautes en français), tirets corrects (– pour un intervalle).
- Chiffres tabulaires dans tout ce qui se compare ou bouge.
- Pas de ligne orpheline d'un mot dans un titre (`text-wrap: balance`, ou un `&nbsp;` à la main).
- Troncature soignée : `text-overflow: ellipsis` ou `line-clamp` sur une limite choisie, jamais un texte coupé net.

## Contenu réel
- Données plausibles et spécifiques : vrais noms, vraies durées, vrais nombres irréguliers (1 284, pas 1 000), dates relatives.
- Copy écrite du point de vue de l'utilisateur, verbes d'action précis (« Écouter la sourate », pas « Commencer »), même mot pour la même action dans tout le parcours.
- Microcopy des états : un vide qui invite à agir, une erreur qui dit comment réparer, sans s'excuser.

## Détails qui signent
Choisis-en un ou deux qui servent la lecture, pas tous :
- Un curseur ou une sélection personnalisés.
- Un favicon et une couleur de barre (`theme-color`) accordés.
- Une ligne de crédit, un folio, une date en petit.
- Une transition de page continue.
- Un compteur, une horloge ou une donnée vivante.
- Un son très discret sur une action rare (dans l'app réelle, coupé par défaut).

## Le test du miroir
Avant de présenter : enlève un accessoire. Cherche l'élément décoratif qui ne sert pas la lecture (une ombre, un badge, un dégradé, une animation) et retire-le. Puis regarde la capture réduite à 25 % : la hiérarchie tient-elle encore ?
