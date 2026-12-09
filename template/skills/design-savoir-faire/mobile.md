# Mobile et micro-interactions

Sur mobile, le gabarit généré empile la version desktop : un en-tête, des cartes, une barre d'onglets à 5 icônes. Une app soignée part du pouce, des gestes et du contexte d'usage (debout, d'une main, en marchant, la nuit).

## Le pouce d'abord
- Les actions fréquentes vivent dans le tiers bas de l'écran. Le haut est pour lire, le bas pour agir.
- Cibles d'au moins 44 × 44 px (48 sur Android), espacées d'au moins 8 px. Une petite icône peut avoir une grande zone de touche (`padding` ou pseudo-élément).
- Marges latérales de 16 à 24 px ; `env(safe-area-inset-*)` pour l'encoche et la barre d'accueil ; `100dvh` au lieu de `100vh`.

## Navigation
- 3 à 5 destinations : barre du bas. Au-delà, ou pour une app à un seul flux, une autre forme : un bouton flottant qui ouvre une feuille, un sélecteur en haut, une navigation par gestes entre écrans.
- La barre du bas n'est pas obligatoire : une app de lecture ou d'écoute gagne souvent à la cacher pendant l'usage et à la faire revenir au défilement vers le haut.
- Retour toujours possible (bouton et geste), titre qui se réduit en haut au défilement.

## Patterns qui font « app » et pas « site »
- Feuille (bottom sheet) : détails, options, lecteur réduit qui s'agrandit. Poignée visible, fermeture au glissement vers le bas, coins hauts arrondis, fond assombri de 30 à 50 %.
- Lecteur ou élément persistant au-dessus de la barre du bas, qui s'ouvre en plein écran par une transition continue.
- Listes avec actions au glissement (swipe), retour visuel pendant le geste, seuil clair.
- Défilement horizontal avec aimantation (`scroll-snap-type: x mandatory`) et un bout de la carte suivante visible (environ 15 % de largeur) pour dire qu'il y a la suite.
- Tirer pour actualiser seulement si les données changent vraiment.
- En-tête qui se condense, grand titre qui devient petit titre.

## Micro-interactions
Chaque micro-interaction a un déclencheur, une règle, un retour et une fin. Elle répond toujours à un geste ou à un changement d'état réel.
- Appui : retour en moins de 100 ms (`:active` qui assombrit ou réduit à `scale(.97)`), sinon l'app paraît lente.
- Bascule et coche : la forme change (pas seulement la couleur), 120 à 200 ms, un léger dépassement possible.
- Chargement : squelette à la forme du contenu final plutôt qu'un rond qui tourne ; état optimiste (l'action s'affiche tout de suite, on corrige en cas d'erreur).
- Réussite : confirmation proportionnée (une coche qui se dessine, un compteur qui monte), jamais de confettis pour une action banale.
- Erreur : le champ dit quoi faire, la forme tremble une fois (`translateX` ±4 px, 3 allers-retours en 300 ms), pas de modale.
- Retour haptique sur iOS et Android dans l'app réelle (Vibration API côté web, très léger) : sur les seuils de glissement et les validations.

## États à prévoir pour chaque écran
Vide (ce qu'on peut faire maintenant), premier lancement, chargement, erreur, rempli, beaucoup de données, hors ligne, mode sombre, grande taille de texte (le texte passe à 200 % sans casser).

## Exemples par famille
- Minimal : pas de barre du bas, un seul bouton d'action en bas à droite, tout le reste en feuilles.
- Ludique : onglets qui rebondissent, illustrations dans les états vides, gros boutons pleins.
- Dense-technique : segmented control, tableaux à défilement horizontal avec première colonne figée.
- Éditorial : lecture plein écran, barre de progression fine en haut, navigation qui disparaît pendant la lecture.
- Organique ou chaleureux : coins généreux, feuilles très douces (ressort amorti), retours sonores discrets.

## Pièges
- Barre du bas à 5 icônes sans libellés, toutes de même poids.
- Boutons trop petits ou collés au bord de l'écran.
- Modales centrées sur mobile au lieu de feuilles.
- Effets de survol qui n'ont pas d'équivalent tactile.
