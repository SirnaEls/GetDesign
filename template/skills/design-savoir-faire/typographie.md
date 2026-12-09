# Typographie

La typo porte 80 % de la personnalité d'un écran. Une interface générique a presque toujours une typo générique : une seule famille neutre, une échelle molle (16/20/24/32), des réglages par défaut.

## Choisir
- Pars du sujet, pas de la mode : son époque, sa matière, ses objets (une partition, une étiquette de pharmacie, un panneau de gare, un manuscrit). Cherche une fonte qui en porte l'écho avec `fonts_search`.
- Une famille peut suffire si elle a de l'amplitude (axes de graisse, de largeur, d'optique). Deux familles : clairement distinctes en rôle et en dessin. Trois : presque jamais.
- Une fonte « de caractère » se dépense dans les titres, le corps reste lisible.
- Écarte les choix par défaut sauf décision écrite : Inter, Roboto, Open Sans, Poppins, Montserrat en titre, et le duo réflexe « serif display + Inter ».

Couples de départ, à vérifier avec `fonts_search` et à dépasser : ce sont des points de départ connus, donc déjà un peu vus.
| Famille | Titres | Corps / détails |
|---|---|---|
| Éditorial | Fraunces (axe SOFT, opsz), Newsreader, Instrument Serif | Source Serif 4, Literata |
| Minimal | Geist, Manrope, Hanken Grotesk (graisses fines, grandes tailles) | la même famille |
| Ludique | Bricolage Grotesque, Gloock, Rubik Mono One | Nunito Sans, Figtree |
| Dense-technique | IBM Plex Sans Condensed, Space Grotesk | IBM Plex Mono, JetBrains Mono (données seulement) |
| Organique | Young Serif, DM Serif Display, Gelasio | Karla, Work Sans |
| Brutaliste | Archivo (axe wdth 62 à 125), Anton, Big Shoulders | Archivo Narrow, Space Mono |
| Chaleureux | Bagel Fat One, Lora, Playfair (axe opsz) | Outfit, Nunito |
| Premium sombre | Syne, Unbounded, Cormorant Garamond très grand | Plus Jakarta Sans, Sora |

## Échelle
- Choisis un ratio qui dit quelque chose : 1,125 à 1,2 pour une interface dense, 1,333 à 1,5 pour une page éditoriale, jusqu'à 1,618 ou des sauts libres pour un écran d'affiche.
- Le contraste d'échelle crée la hiérarchie, pas le gras partout. Un titre à 4 ou 6 fois la taille du corps se remarque ; à 1,5 fois, rien ne se passe.
- Tailles fluides : `font-size: clamp(2.5rem, 1.2rem + 5.5vw, 7rem)`. Sur mobile 390 px, un grand titre tient souvent entre 40 et 64 px.
- Trois niveaux de texte par écran suffisent la plupart du temps. Un quatrième doit se justifier.

## Réglages fins (là où un humain se voit)
- Interlignage : titres 0,9 à 1,1 ; corps sans serif 1,45 à 1,6 ; corps serif 1,55 à 1,7. Plus la ligne est longue, plus l'interlignage monte.
- Approche : on resserre les grands titres (-1 % à -4 %), on desserre les petites capitales et les toutes petites tailles (+2 % à +8 %). Jamais d'interlettrage positif sur un texte courant.
- Longueur de ligne : 45 à 75 caractères (`max-width: 66ch`).
- `text-wrap: balance` sur les titres, `text-wrap: pretty` sur les paragraphes (évite la veuve).
- Axes variables : `font-optical-sizing: auto` ; une grande serif avec `opsz` haut a des empattements plus fins, plus élégants.
- Chiffres : `font-variant-numeric: tabular-nums` pour les colonnes et compteurs, `oldstyle-nums` dans un texte éditorial, `slashed-zero` pour des codes.
- Ponctuation française : espace fine insécable avant ; : ! ? (U+202F), guillemets « » avec espaces, apostrophe typographique ’.
- `hanging-punctuation: first` et un léger retrait optique des guillemets ouvrants dans les grandes citations.
- Chargement : `<link rel="preconnect">` vers fonts.gstatic.com, `display=swap`, seulement les graisses utilisées.

## Arabe et RTL
- Une vraie fonte arabe, choisie pour son style : naskh lisible (Noto Naskh Arabic, Amiri pour le texte coranique classique, Scheherazade New), kufi géométrique (Reem Kufi, Noto Kufi Arabic), contemporain (IBM Plex Sans Arabic, Readex Pro, Alexandria). `fonts_search` avec `script: arabic`.
- L'arabe paraît plus petit à taille égale : compte 1,15 à 1,35 fois la taille du latin voisin, et un interlignage plus haut (1,8 à 2,2 pour un texte vocalisé, les harakat ont besoin de place).
- Jamais d'interlettrage sur l'arabe (ça casse les liaisons). Jamais de faux gras ni de faux italique.
- `dir="rtl"` et `lang="ar"` sur l'élément, propriétés logiques (`margin-inline-start`, `padding-inline`, `text-align: start`). Les icônes directionnelles se retournent, pas les icônes de lecture audio.
- Mélange latin et arabe sur une même ligne : aligne les lignes de base à l'œil, ajuste la taille de l'une des deux pour que les hauteurs visuelles se répondent.

## Exemples de gestes forts (choisir selon la lecture)
- Éditorial : titre serif à 112 px, -3 %, en deux lignes cassées à la main, chapô à 22 px en italique.
- Minimal : une seule grotesque, trois tailles seulement, toute la hiérarchie par la taille et le gris.
- Dense-technique : 13 px partout, mono pour les valeurs, petites capitales espacées pour les en-têtes de colonnes.
- Ludique : graisse 800 très large, lettres qui réagissent au survol par l'axe de graisse.
- Brutaliste : condensée géante qui déborde du cadre, coupée par le bord de l'écran.
