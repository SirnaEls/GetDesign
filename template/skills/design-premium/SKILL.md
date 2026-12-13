---
name: design-premium
description: Le workflow par défaut de getdesign pour sortir une interface au niveau des meilleures apps du moment (Apple Design Awards, Apple Music, Things, Flighty, Opal…). Vraies références capturées et regardées, extraction mesurée, pack concret (benchmark, tokens verrouillés, chorégraphie, primitifs codés, interdits), puis boucle de Visual QA par captures jusqu'à un rendu publiable. À utiliser dès qu'on demande un design, une refonte, un écran ou « du premium ».
---

# Design premium : vraies refs → pack → rendu → Visual QA

Le seul critère est le **rendu visuel final**. Tout ce qui suit sert à ça ; rien ne se fait de mémoire.

## 1. Recherche terrain (obligatoire, avant tout dessin)
1. Choisis 8 à 12 apps réelles et actuelles : 2 du domaine (pour voir les clichés à battre), 3 à 5 qui font **le même geste** au plus haut niveau (lecteur → Apple Music ; liste → Things ; données → Flighty ; lecture → Speechify, Vocabulary), 2 ou 3 lauréates ou finalistes des Apple Design Awards récentes qui règlent le problème « sans photo ».
2. Récupère leurs **vraies captures** : `getdesign apps "<requête>" --use` (captures App Store), `getdesign scrape <url>` pour un site, `apps_search` / `bank_add_item` par MCP. Si le réseau de la session est fermé, lance le téléchargement sur la machine de l'utilisateur et mets les fichiers dans `design/research/refs-<date>/`.
3. **Regarde chaque capture** (planche contact, image par image). Pas de nom cité sans capture vue.

## 2. Extraction (une fiche par référence retenue, dans `design/pack/benchmark.md`)
Pour chacune, mesuré sur la capture :
1. squelette de navigation et densité (combien d'éléments au-dessus de la ligne de flottaison) ;
2. typographie : familles, tailles et ratio entre niveaux, graisses, interlignage, tracking ;
3. couleur : part de neutres / accent / surfaces ; luminance, filets, flous, transparences ;
4. visuels : d'où vient la richesse, et **comment l'écran reste beau sans photo** ;
5. écran phare : composition, point focal, **moment signature** (transition, geste, mise en scène).
Puis la **synthèse croisée** : quelle mécanique on prend à qui, et ce qui rend le tout singulier (jamais un clone, jamais une moyenne).

## 3. Le pack (fichiers courts et exécutables, dans `design/pack/` et `design/tokens.json`)
1. `benchmark.md` : les 3 à 5 refs gardées + la mécanique exacte empruntée à chacune.
2. `design/tokens.json` **verrouillé** : neutres teintés, accent chirurgical, vraies polices, échelle typo, espacements multiples de 4, rayons (3 au plus + cercle/pilule), surfaces, courbes. `getdesign tokens` puis `getdesign lint` : tout passe par eux.
3. `choregraphie.md` : par écran clé, son point focal, ses proportions (px), 1 interaction signature (déclencheur, mécanique, physique ms, fallback reduced-motion) → `getdesign signature add`.
4. `primitives.html` : 3 à 5 composants irréprochables (en-tête, ligne de liste, composant phare, contrôles, état vide) : l'étalon visuel du reste.
5. `interdits.md` : 6 à 8 règles binaires JAMAIS / TOUJOURS tirées du domaine et des refs.

## 4. Lois non négociables (mesurées par `getdesign check` et `getdesign qa`)
- **Les besoins d'abord** : chaque flux de `ux.json` passe (`getdesign ux jouer`), dans son budget de gestes et avec les seuils de son contexte. Aucune décision visuelle ne rajoute un geste, ne cache l'action principale ou ne fait lire quand les yeux sont pris.
- **Un seul point focal** par écran : le héros est monumental (≥ 1,5 × le niveau suivant), pas un décor.
- **Zéro placeholder IA** : ni avatar à initiale, ni tuile dégradée, ni icône dans un rond de couleur, ni carte dans une carte, ni badge fluo. Sans vraie photo : typographique, architectural, éditorial, lumière, matière.
- **Zones de sécurité** : aucun filigrane, texte de fond ou visuel ne touche un contrôle, une barre ou une métadonnée. Pas de texte décoratif en pseudo-élément.
- **Flottants voilés** : un mini-lecteur, une barre ou un bouton flottant a toujours un voile (dégradé vers le fond) derrière lui, et la liste une marge basse qui laisse le dernier élément au-dessus. Dans une pilule compacte, pas de rond plein qui l'écrase : un glyphe seul ou un rond nettement plus petit.
- **Fondus étanches** : un conteneur défilant à masque en fondu finit totalement transparent assez tôt pour qu'aucun texte ni diacritique ne flotte au ras des contrôles du bas.
- **Un seul langage géométrique** : rayons, filets, inputs, graisses ; espacements sur 4 px.
- **Vrai contenu, stress-test dès le départ** : noms les plus longs, RTL, vide, erreur, actif (`data-cas`). Un nom ne casse jamais sur 3 lignes.
- **AA mesuré**, états focus/actif soignés, `tabular-nums`, ressorts tendus, aucun `ease-in-out` mou ni animation gadget.

## 5. Rendu puis Visual QA (boucle obligatoire)
```bash
getdesign qa design/work/<ecran>.html                       # passe 1 : rendu réel, parcours joué, captures
# regarde chaque capture de design/work/qa/<nom>/passe-01/ à côté des refs, en DA intransigeant ;
# corrige par soustraction et recalibrage (supprime ce qui pollue, pousse ce qui est timide, aligne)
getdesign qa design/work/<ecran>.html --note "ce que j'ai vu et corrigé"   # passe 2, 3…
getdesign qa valider design/work/<ecran>.html                # refusée sous 2 passes, avec une erreur, ou si le fichier a changé
```
Prends aussi tes propres captures à 2× des états clés (lecteur en cours, transition, vide, erreur) et regarde-les : la mesure ne voit pas tout. Ne livre pas tant que la capture ne tiendrait pas sur Layers ou Mobbin à côté des refs.

## 6. Itérer ensuite (chaque retour)
Chaque retour de l'utilisateur passe par `/design-iterate` : `getdesign focus <fichier> "<élément touché>"` (patterns des meilleures apps, captures à regarder, composition mesurée), fiche remplie avec 3 captures vues et 3 à 5 améliorations dont une appliquée, puis cette même Visual QA. Appliquer le retour seul ne suffit pas : l'élément doit sortir mieux composé.

## 7. Livrer
Une seule direction, irréprochable. Montre : les refs vues et ce qu'on en a pris, les captures finales après QA, et ce qui reste ouvert. Pas d'architecture, pas de variantes bâclées.
