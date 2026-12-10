# Niveau produit

Une interface peut être propre, sobre, sans aucun trait de slop… et rester une maquette. Ce qui sépare une maquette d'une app qu'on a envie d'ouvrir, c'est le niveau produit : la navigation, la profondeur, les images, la façon dont un écran devient le suivant, la sensation que tout a été pensé pour le pouce et pour le contenu. Ce niveau se mesure sur des apps publiées (App Store, Google Play : `getdesign apps search`), pas sur des sites web éditoriaux.

Leçon vécue (déc. 2026) : une v1 très sobre (fond uni, filets fins, une seule forme) était propre et cohérente avec son concept, et l'utilisateur l'a jugée « mieux mais pas waouh ». La version qu'il a adorée gardait la même idée, mais portée par des codes produit : matière, images en grand, éléments flottants, transitions continues, contenu vivant sur l'écran clé. Ces codes étaient interdits par les règles anti-slop du projet. Ce qu'il faut retenir est le principe, pas la solution : ne reprends ni sa palette ni son système d'un projet à l'autre. **L'anti-slop vise les clichés du sujet et les gabarits, pas les codes des meilleures apps.**

## Les codes d'une app de 2026 (à choisir selon le produit, pas à empiler)
- **Navigation flottante** : barre d'onglets en pilule détachée du bord (marges 12 à 16 px), en verre (flou 20 à 30 px, saturation 1,3 à 1,5, filet intérieur blanc à 8–12 %, reflet de 1 px en haut), pastille active qui glisse avec un ressort. 3 à 5 destinations, icône + libellé court.
- **Élément persistant** au-dessus de la barre (lecteur, panier, appel en cours, minuteur) : même verre, 64 à 72 px, image ou état à gauche, une ou deux actions à droite, progression en filet de 2 px, glisser pour passer au suivant, toucher pour ouvrir en plein écran.
- **Transitions continues** : l'objet touché devient l'écran suivant (vignette → en-tête, carte → page, mini-lecteur → plein écran par masque `clip-path` ou FLIP, 450 à 560 ms, `cubic-bezier(.16,1,.3,1)`). Aucun écran n'apparaît « de nulle part ».
- **Couleur tirée du contenu** : chaque contenu fort (artiste, album, lieu, voix) donne une teinte d'ambiance (dégradé radial en haut, fond de page, lecteur). Une teinte choisie par contenu et désaturée vaut mieux qu'une extraction automatique criarde.
- **Images en grand** : portraits et visuels en cartes hautes (ratio 3/4 à 1/1,1), bord perdu, fondu vers la couleur de la carte (`mask-image`) au lieu d'une vignette carrée. Page d'un contenu = image héros en pleine largeur (380 à 460 px de haut) avec le nom posé dessus en 36 à 44 px, graisse 600, approche −3 %.
- **Profondeur et matière** : fond quasi noir teinté, cartes à peine plus claires avec filet intérieur, verre sur ce qui flotte, flou du visuel principal en fond du lecteur ou du héros (blur 45 à 60 px, luminosité 0,5), grain léger (5 à 8 %). Ombres seulement sous ce qui flotte vraiment.
- **Le contenu vivant au cœur de l'écran clé** : paroles qui défilent, texte synchronisé, carte qui se met à jour, progression lisible dans l'unité du domaine (versets, chapitres, kilomètres), pas seulement « 12:04 / 41:15 ».
- **En-têtes qui vivent** : grand titre en tête de chaque onglet (32 à 36 px, graisse 500 à 600), barre compacte en verre qui apparaît au défilement, héros qui s'étire au tirage et part en parallaxe.
- **Feuilles** plutôt que modales : coins 28 à 32 px, détachées du bas de 8 px sur iOS récent, verre, poignée, fermeture au glissement.
- **Micro-interactions qui répondent** : `scale(.92–.97)` à l'appui, signet qui « pop » au marquage, téléchargement en anneau qui se remplit puis coche, toast en haut avec la vignette du contenu, retour haptique léger sur les seuils.
- **Accueil contextuel** : l'écran d'ouverture sait l'heure, le jour et ce qu'on faisait (reprise en grand, suggestions « pour ce moment », rangée de contenus favoris en cartes), pas un catalogue neutre.

## Densité et rythme d'une app (mesures de départ)
- Marges latérales 20 px ; écart entre sections 32 à 40 px ; titre de section 18 à 20 px graisse 500 avec une action « Tout voir » à droite.
- Lignes de liste 64 à 72 px, vignette 44 à 52 px (rayon 12 à 14 px, ou rond pour une personne), deux lignes de texte (16 px / 13 px), actions à droite en cibles de 40 à 44 px.
- Carrousels horizontaux avec aimantation et un bout de la carte suivante visible.
- Une seule surface claire pleine par écran : le bouton principal.

## Le test du niveau produit (avant de présenter)
Pose ta capture à côté de 2 écrans des meilleures apps de la barre de niveau (`getdesign critique --refs`) et réponds honnêtement :
1. À 25 % de la taille, est-ce que ça ressemble à une app qu'on télécharge, ou à une maquette de site ?
2. Y a-t-il de vraies images, en grand, et une couleur qui vient du contenu ?
3. La navigation et l'élément persistant sont-ils au niveau de la barre (flottants, matière, état actif vivant) ?
4. Peut-on passer d'un écran à l'autre, et chaque passage est-il une transition continue ?
5. L'écran clé montre-t-il le contenu vivant, ou seulement des contrôles ?
6. Est-ce que c'est complet : recherche, liste, détail, lecteur ou action principale, états vides, retours ?
Si une réponse est non, c'est là que tu dépenses la passe suivante.

## Ce qui reste interdit
Les clichés du sujet (pour une app religieuse : or, vert, motifs géométriques en fond, croissants, lanternes ; pour la méditation : dégradés pastel, lotus ; pour la finance : bleu marine et graphiques néon ; `getdesign concept check` les cherche) et les gabarits sans contenu : dégradés violets, cartes identiques en grille sans image, icônes dans des carrés colorés, copy creuse. Le verre et la profondeur ne sont pas du slop quand ils portent quelque chose qui flotte réellement au-dessus du contenu.
