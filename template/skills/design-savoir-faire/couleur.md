# Couleur

Une palette générique, c'est : un fond blanc ou presque noir, un gris bleuté, un accent saturé posé partout. Une palette de studio a des rôles, une température, une matière, et un accent rare.

## Construire
- Pars d'une matière du sujet (pierre, encre, papier kraft, néon, laiton, peau, végétal) plutôt que d'une teinte de marque abstraite. Nomme les couleurs par ce qu'elles sont (`--color-encre`, `--color-calcaire`), puis mappe-les sur des rôles (`--color-bg`, `--color-fg`, `--color-accent`).
- Travaille en OKLCH : `oklch(L C H)`. La clarté L est perçue de façon régulière, donc une rampe se fait en faisant varier L à teinte constante, avec un chroma qui baisse aux extrêmes. `color_check` te donne une rampe et ses contrastes.
- 4 à 6 couleurs nommées suffisent : 2 ou 3 neutres (teintés, jamais un gris pur sans intention), 1 accent, éventuellement 1 couleur secondaire et les couleurs d'état.
- Neutres teintés : un gris qui emprunte 1 à 3 % de chroma à l'accent ou à la matière (chaud vers 60-80°, froid vers 230-260°). C'est ce qui donne de l'unité.
- L'accent est rare : une action principale, un état, un détail signature. Si tout est accentué, rien ne l'est.

Départs selon la famille (exemples, pas des recettes) :
- Éditorial : papier à peine teinté (L 96 %, C 0,01), encre pas tout à fait noire, un rouge d'imprimerie ou un bleu de Prusse pour les liens.
- Minimal : deux neutres très proches, la hiérarchie par la valeur, accent quasi absent.
- Ludique : 3 couleurs franches de même clarté perçue (même L, teintes espacées), aplats sans dégradé.
- Dense-technique : fond neutre froid, couleurs sémantiques désaturées, une seule couleur vive pour l'alerte.
- Organique : terre, mousse, argile ; contrastes doux, texture plutôt qu'écart de teinte.
- Premium sombre : fond L 12 à 18 % légèrement teinté, texte L 90 % (pas blanc pur), un métal (laiton, champagne) en accent.
- Brutaliste : noir et blanc purs assumés plus une couleur d'alerte, ou une couleur pleine page.

## Contraste
- WCAG AA : 4,5:1 pour le texte courant, 3:1 pour le grand texte (≥ 24 px, ou 18,66 px gras) et les éléments d'interface. APCA (Lc) est plus juste sur fond sombre : vise Lc 75 pour le corps, Lc 60 pour le texte secondaire, Lc 45 pour les grands titres.
- Vérifie avec `color_check` plutôt qu'à l'œil, surtout les gris secondaires et le texte posé sur une photo.
- Texte sur image : voile dégradé localisé sous le texte, ou fond plein derrière une étiquette. Pas de texte blanc lâché sur une photo claire.

## Clair et sombre
- Le sombre n'est pas une inversion. On baisse la saturation des accents (de -10 à -20 % de chroma), on remonte leur clarté, on remplace les ombres par des surfaces plus claires (élévation = surface plus claire de 3 à 6 % de L).
- Évite le noir pur (#000) sous du texte blanc pur : fatigue, halo. Évite aussi le « noir teinté par défaut » (#0B0B0B, #111) qui trahit le gabarit : choisis la teinte de ton fond.
- `color-scheme: light dark` et `light-dark()` pour les deux thèmes ; les tokens sombres vont dans `$themes.dark` de tokens.json.

## Matière (ce qui empêche le plat)
- Grain : un bruit SVG (`feTurbulence`) à 3 à 6 % d'opacité en `mix-blend-mode: multiply` ou `overlay`.
- Lumière : un dégradé radial très large et très faible qui suggère une source, pas un « blob » décoratif.
- Profondeur : ombres en plusieurs couches teintées de la couleur du fond (voir finitions.md), pas une seule ombre grise.
- Papier, tissu, métal : une texture photo réelle à faible opacité vaut mieux qu'un dégradé.
- Duotone ou monotone sur les images pour qu'elles entrent dans la palette (voir images.md).

## Pièges
- Dégradé violet-bleu, texte en dégradé, « glow » néon par défaut.
- Accent terracotta sur fond crème avec une serif (le tic IA le plus courant en 2025-2026), ou noir plus un vert acide : légitimes si la lecture les appelle, jamais par défaut.
- Couleurs d'état criardes (#ff0000, #00ff00) au lieu de teintes accordées à la palette.
- Plus de 2 couleurs vives sur un même écran sans système.
