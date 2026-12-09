# Mise en page

Le gabarit généré : tout centré, une colonne de sections de même hauteur, chaque contenu dans une carte arrondie, trois cartes côte à côte, le même espacement partout. La mise en page d'un studio a une grille, une tension et un rythme.

## Grille
- Choisis la grille avant de dessiner, et écris-la : 12 colonnes pour une page riche, 6 ou 8 pour un éditorial, 4 colonnes et marges de 20 à 24 px sur mobile, ou une grille modulaire (lignes et colonnes) pour un écran d'affiche.
- Les éléments s'accrochent à des lignes de la grille, pas au centre par défaut. L'alignement à gauche est presque toujours plus fort et plus lisible que le centré.
- Asymétrie voulue : un titre qui démarre en colonne 1 et un texte qui démarre en colonne 7 créent une tension que le centrage n'a jamais.
- `display: grid` avec des lignes nommées (`grid-template-columns: [full-start] 1fr [content-start] repeat(8, minmax(0, 6rem)) [content-end] 1fr [full-end]`) permet de faire sortir une image en pleine largeur sans casser la grille.

## Espacement et rythme
- Une échelle d'espacement (4 ou 8 px de base) et pas d'exception. Mais pas le même pas partout : les écarts doivent dire ce qui va ensemble (loi de proximité). L'espace interne d'un groupe est nettement plus petit que l'espace entre groupes (rapport 1:2 à 1:4).
- Rythme vertical : alterne des zones denses et des respirations, comme des pages qu'on tourne. Une section de 120 px de marge après une section de 32 px se sent.
- Marges généreuses par choix (minimal, éditorial, premium) ou serrées par choix (dense, brutaliste). Le milieu mou est le plus banal.

## Hiérarchie
- Un seul point focal par écran. Demande-toi ce que l'œil doit voir en premier, en second, en troisième, et vérifie sur la capture en plissant les yeux (ou en floutant la capture).
- Outils de hiérarchie, du plus fort au plus discret : taille, position, contraste de valeur, couleur, graisse, espace autour. Utilise-en peu à la fois.
- La structure visuelle est une information : filets, numéros, étiquettes, encadrés doivent encoder quelque chose. Des numéros 01 / 02 / 03 seulement si le contenu est vraiment une séquence.

## Composer autrement que par des cartes
Archétypes à considérer selon le contenu (pas tous dans le même écran) :
- Liste éditoriale : grandes lignes séparées par des filets, métadonnées alignées en colonnes à droite.
- Index : tableau typographique, survol qui révèle une image.
- Plein écran : un seul contenu par écran, défilement par aimantation (`scroll-snap`).
- Mosaïque irrégulière : tailles qui suivent l'importance, pas une grille uniforme.
- Bento : seulement si les blocs ont des tailles et des rôles vraiment différents.
- Bande horizontale : un défilement latéral pour une collection, le reste vertical.
- Split : moitié image fixe, moitié contenu qui défile.
- Carte unique : un objet au centre de l'écran, manipulable (ludique, produit physique).

## Densité
- Choisis la densité selon l'usage : un outil quotidien supporte et mérite de la densité (tableaux à 32-40 px par ligne) ; un moment contemplatif demande du vide.
- La densité se gère par l'alignement, pas en rapetissant tout : une colonne de valeurs alignées à droite en chiffres tabulaires se lit vite même serrée.

## Responsive
- Container queries (`@container`) pour qu'un composant s'adapte à sa place, pas seulement à l'écran.
- Sur mobile, réorganise (ordre, ce qui disparaît, ce qui devient une feuille) au lieu d'empiler la version desktop.
- Vérifie les deux captures : 390 px et 1440 px. Une composition forte en desktop qui devient une pile banale en mobile est un échec.

## Pièges
- Hero centré, sous-titre gris, deux boutons, puis trois cartes : le gabarit de landing.
- Toutes les sections de même hauteur et même fond.
- Bordure + ombre + fond + rayon sur le même élément.
- Éléments flottants qui ne s'alignent sur rien.
