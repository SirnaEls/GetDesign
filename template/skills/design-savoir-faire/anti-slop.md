# Anti-slop

Le slop, ce n'est pas un style : c'est un choix par défaut qui apparaît quel que soit le sujet. Chaque trait ci-dessous est légitime si la lecture et le brief l'appellent explicitement. Il devient du slop quand il arrive par réflexe. Le test : « serais-je arrivé exactement là avec un autre brief ? » Si oui, c'est un défaut, pas un choix.

## Les silhouettes de l'IA en 2026 (à ne prendre qu'en connaissance de cause)
1. Fond crème (près de #F4F1EA) + grande serif contrastée + accent terracotta ou argile (près de #D97757).
2. Fond quasi noir + un seul accent vert acide ou vermillon.
3. Gazette : filets fins, rayon zéro, colonnes serrées façon journal.
4. Kit SaaS : contenu découpé en cartes arrondies identiques, même rayon partout, même ombre grise douce, dégradés en décor.
5. Dégradé violet-indigo, texte en dégradé, blobs flous en fond, verre dépoli posé sur du contenu qui ne flotte pas (le verre d'une barre ou d'un lecteur flottant n'est pas concerné).

## Tics de structure
- Hero centré, sous-titre gris, deux boutons, puis trois cartes « Feature ».
- Une icône dans un carré arrondi coloré au-dessus de chaque carte.
- Grand chiffre + petit libellé + statistiques + accent en dégradé, comme héros par défaut.
- Numéros 01 / 02 / 03 sur un contenu qui n'est pas une séquence.
- Toutes les sections de même hauteur, même fond, même marge.
- Mockup de téléphone incliné qui flotte.

## Tics typographiques
- Inter, Roboto ou la police système sans décision écrite ; plus de deux familles.
- Une étiquette en capitales espacées (« eyebrow ») au-dessus de chaque titre.
- Un seul mot du titre en italique, en gras ou en couleur.
- Métadonnées jointes par des points médians (« A · B · C ») partout ; libellés « MOT — fragment » avec tiret long.
- Une mono pour tous les petits libellés de données, par habitude.
- Des étiquettes mono entre crochets (« [ LECTURE ] », « [01] », « [ NOUVEAU ] ») : le tic le plus reconnaissable des maquettes générées. `getdesign lint` le signale.
- Les clichés du sujet : la première image qui vient pour le domaine (religion : or, vert, motifs géométriques, croissants ; méditation : dégradés pastel, lotus ; finance : bleu marine, néon ; nature : vert feuille). `getdesign concept check` les cherche dans le concept et la palette.
- « → » ajouté au texte de chaque lien ou bouton.

## Tics de mouvement et de matière
- Chaque section qui monte en fondu au scroll ; cartes qui montent au survol ; `ease` partout.
- Ombre `rgba(0,0,0,.1)` sous tout ; bordure + ombre + fond sur le même élément.
- Noir teinté par défaut (#0B0B0B, #111) à la place d'un vrai choix de fond.

## Tics de contenu
- Emojis en guise d'icônes, badges « ✨ Nouveau ».
- Copy creuse : « Débloquez », « Sans effort », « Révolutionnez », « Boostez », « Tout-en-un », « Passez au niveau supérieur », lorem ipsum.
- Données rondes et fausses (1 000 utilisateurs, 99 %), prénoms génériques, témoignages inventés.
- Un titre qui vend au lieu de dire ce que l'écran permet de faire.

## Le contrôle avant de présenter
1. Regarde la capture à 25 % de sa taille : reconnais-tu le sujet sans lire ? Sinon, la direction ne porte rien de spécifique.
2. Passe les listes ci-dessus ; pour chaque trait présent, écris pourquoi la lecture l'appelle, ou retire-le.
3. Compare à « la version à battre » de `design/concept.md` : si elles se ressemblent, recommence la partie qui ressemble.
4. Cherche l'audace : un seul endroit doit être mémorable. S'il n'y en a aucun, c'est sage ; s'il y en a cinq, c'est bruyant.
5. Applique le test du miroir de `finitions.md`.

## Ce qui n'est PAS du slop : les codes des meilleures apps
Le verre sur ce qui flotte (barre d'onglets, mini-lecteur, feuilles), une ombre sous ce qui flotte vraiment, de grandes images à bord perdu, une couleur d'ambiance tirée du contenu, un mini-lecteur persistant, des transitions où l'objet touché devient l'écran suivant : ce sont les codes des apps de référence de 2026, pas des tics d'IA. Les interdire par principe donne des maquettes austères (leçon vécue, voir `niveau-produit.md`). Le test reste le même : sont-ils là parce que le produit en a besoin (quelque chose flotte, le contenu a des images, il y a un élément persistant) ou par réflexe ?

## Ce qu'on ne corrige PAS au nom de l'anti-slop
Une direction étrange, très vide, très dense, clivante ou volontairement brute n'est pas du slop si elle est voulue et exécutée avec soin. Le contraire du slop n'est pas le « bon goût » : c'est la décision.
