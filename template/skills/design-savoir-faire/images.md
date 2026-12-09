# Images et direction photo

Les images génériques : photo stock souriante, mockup de téléphone flottant incliné, illustration 3D en pâte à modeler, blob flou. Une direction photo dit quoi montrer, comment le cadrer et comment le traiter pour que toutes les images parlent la même langue.

## Décider avant de placer
- Quel est le rôle de l'image ici : preuve (le vrai produit, la vraie personne), ambiance (une matière, un lieu), information (schéma, carte), ou rien ? Une interface sans image peut être plus forte qu'une interface avec des images faibles.
- Une direction en une phrase, écrite dans la lecture : « détails de mains et d'objets, lumière rasante du matin, jamais de visage » ou « aplats de couleur avec la pochette seule, coins nets ».

## Sources, dans l'ordre
1. Les vraies images du projet (`design/assets/`, `getdesign assets add`).
2. Des photos libres via `images_search` (Openverse, ou Unsplash si une clé est configurée), choisies pour leur cohérence entre elles plutôt qu'une par une. Garde le crédit.
3. Une image construite : typographie, motif SVG, forme géométrique, texture, carte, objet dessiné en CSS.
4. Un emplacement neutre au bon ratio, prévu pour une vraie photo, avec une légende qui dit ce qu'il contiendra.
Ne dessine jamais le visage d'une personne réelle et ne simule pas une photo par une illustration.

## Cadrage
- Recadre pour le rôle : un détail serré en vignette, un plan large en pleine page. Un recadrage assumé (un visage coupé au front, un objet qui sort du cadre) est plus fort qu'une image entière.
- Ratios cohérents dans une même série : 4:5 et 3:4 pour le portrait (mobile), 3:2 et 16:9 pour le paysage, 1:1 pour une pochette. `aspect-ratio` + `object-fit: cover` + `object-position` réglé à la main sur le sujet.
- Laisse de l'air dans l'image si du texte doit s'y poser, plutôt que d'assombrir toute la photo.

## Traitement (pour faire entrer l'image dans la palette)
- Duotone : `filter: grayscale(1)` puis un calque `mix-blend-mode: multiply` (ombres) et `screen` (lumières) aux couleurs de la palette ; ou un filtre SVG `feColorMatrix`.
- Monochrome chaud ou froid : `grayscale(1) sepia(.2)` puis `hue-rotate` mesuré.
- Grain photo commun à toutes les images, contraste légèrement réduit pour une ambiance calme, augmenté pour une ambiance brute.
- Coins : même rayon que le système (ou aucun). Pas d'ombre portée sous une photo par défaut ; une fine bordure intérieure (`box-shadow: inset 0 0 0 1px rgb(0 0 0 / .06)`) suffit à la détacher d'un fond clair.

## Composition avec le texte
- Éditorial : image pleine largeur, légende en petite taille alignée sur la grille, crédit.
- Minimal : une seule image, beaucoup de vide autour.
- Ludique : images détourées qui débordent de leur cadre, posées de travers de 2 à 4°.
- Dense : vignettes petites, régulières, qui servent à reconnaître, pas à décorer.
- Premium sombre : produit éclairé sur fond noir, lumière qui sculpte, reflets.
- Organique : textures et matières en gros plan, bords irréguliers (masque SVG).

## Technique
- `loading="lazy"` hors du premier écran, `decoding="async"`, `width` et `height` posés pour éviter les sauts.
- `srcset` et `sizes` dans l'app réelle ; AVIF ou WebP.
- Révélation : masque (`clip-path`) ou montée de 4 à 8 % d'échelle qui redescend (`scale(1.06)` vers `1`), pas un simple fondu.
- `alt` qui décrit le contenu utile, `alt=""` pour une image purement décorative.

## Pièges
- Mockup de téléphone incliné qui flotte avec une ombre.
- Illustrations isométriques ou 3D génériques, personnages « Corporate Memphis ».
- Images de styles différents côte à côte (une photo, une illustration, une icône 3D).
- Texte blanc sur photo claire sans voile.
