# Règles du design system

Ce fichier est lu par Claude avant tout travail d'interface. Les règles du projet passent avant les règles génériques.

## Règles du projet
_Ajoutées au fil des itérations (ex : "jamais plus d'un bouton primaire par écran", "les montants sont toujours en mono")._

## Tokens
- Aucune valeur en dur : couleurs, polices, tailles, espacements, rayons et ombres viennent de `design/tokens.json` (variables CSS de `design/build/tokens.css` ou classes Tailwind générées).
- Un besoin non couvert ? On ajoute un token dans `tokens.json`, on ne contourne pas.
- Espacements sur l'échelle `space` uniquement. Rythme vertical régulier.

## Typographie
- Une hiérarchie lisible en 3 niveaux maximum par écran (titre, sous-titre/label, corps).
- Titres serrés (`letterSpacing.tight`, `lineHeight.tight`), corps confortable (`lineHeight.normal`), 60 à 75 caractères par ligne.
- Chiffres tabulaires pour les tableaux et montants.

## Couleur
- L'accent est rare : une action principale par écran. Le reste de l'UI vit dans les neutres.
- Contraste WCAG AA minimum (4.5:1 texte, 3:1 éléments d'interface).

## Composants et états
- Chaque composant interactif a ses états : défaut, hover, focus visible, actif, désactivé, chargement, erreur.
- Chaque écran a ses états : vide, chargement, erreur, rempli, beaucoup de données.

## Anti-slop : interdit sauf demande explicite
- Dégradés violet/bleu génériques, blobs flous en fond, verre dépoli posé sur du contenu qui ne flotte pas. (Le verre d'une barre de navigation, d'un mini-lecteur ou d'une feuille flottante est un code produit, pas du slop : voir `niveau-produit.md`.)
- Emojis comme icônes, icônes dans des carrés arrondis colorés au-dessus de chaque carte.
- Grilles de 3 cartes identiques "Feature / Feature / Feature" par réflexe.
- Tout centré, tout en `rounded-2xl`, ombres partout, bordures + ombres + fond sur le même élément.
- Copy générique : "Unlock the power of", "Seamless", "Revolutionize", "Elevate", "Supercharge", lorem ipsum.
- Textes en dégradé, badges "✨ New" partout, hero avec mockup flottant incliné par défaut.
- Inter/Roboto par défaut sans choix conscient ; plus de 2 familles de polices.
- Animations décoratives qui ne servent pas la compréhension.

## Ce qu'on vise à la place
- Un parti pris clair issu de la vision, visible dès le premier écran.
- De la vraie donnée et de la vraie copy, spécifiques au produit.
- Des détails soignés : alignements optiques, tailles d'icônes cohérentes, micro-interactions utiles.
- Asymétrie et contraste d'échelle quand ça sert la hiérarchie.
