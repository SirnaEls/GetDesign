---
name: design-iterate
description: Itère sur la proposition choisie, version après version (v2, v3, v4…), à partir des retours de l'utilisateur. Chaque itération cherche d'abord comment les meilleures apps font l'élément touché (vraies captures, bibliothèques de composants, banque), mesure sa composition, applique le retour ET au moins une amélioration de composition, puis passe la Visual QA. À utiliser dès qu'une direction est choisie et que l'utilisateur dit ce qu'il veut changer.
---

# Itérations

Après `/design-compare` ou `/design-premium`, on n'explore plus : on affine une direction. Mais affiner ne veut pas dire « appliquer le retour au pied de la lettre » : à chaque itération, l'élément touché doit sortir **mieux composé** qu'avant, sur la même base visuelle.

Chaque itération suit ces 5 étapes, dans l'ordre. Aucune n'est optionnelle.

## 1. Trouver la base et l'élément touché
- Base : la dernière itération (`design/work/vN/…` ou `meta.json` → `iterations`), sinon le choix final (`adopted`). Lis la lignée : retours déjà appliqués, `design/concept.md`, `design/pack/` (benchmark, chorégraphie, interdits), et regarde la dernière capture.
- Nomme l'élément que le retour touche, avec les mots du métier : « transport du lecteur », « curseur de progression », « défilement des versets », « ligne de liste »… Un retour qui touche plusieurs éléments = plusieurs focus (un par élément).
- Copie la base dans le nouveau fichier (`design/work/vN+1/…`) AVANT toute modification.

## 2. Focus : recherche ciblée + composition mesurée (avant de coder)
```bash
getdesign focus design/work/vN/ecran.html "transport du lecteur, curseur, versets" --selector "#player" --clic "Mishary" --clic "Al-Baqarah"
```
`--clic` (texte, aria-label ou sélecteur CSS) amène l'écran dans l'état voulu ; `--selector` délimite la zone. La commande :
- reconnaît le type d'élément et propose **quelles apps regarder et quoi y regarder** (Apple Music, Apple Podcasts, Things, Flighty, Speechify…), les pages de bibliothèques de composants (Apple HIG, Material 3, shadcn), les principes et micro-interactions du genre ;
- liste les captures **déjà présentes** dans le projet (`design/research/refs-*/`, moodboard) et dans la banque partagée ;
- mesure la composition sur le rendu réel : rangée de contrôles sans hiérarchie, primaire timide, glyphes serrés, zone morte, texte fantôme, hiérarchie typographique timide, trop de tailles, rythme irrégulier, alignements à 1-5 px près, cibles < 44 px, point focal dilué ; et capture l'écran et la zone à 2× ;
- écrit la fiche `design/work/focus/<nom>/fiche-NN.md`.

Puis, toi :
1. **Récupère les captures manquantes** : `getdesign apps search "<app>"` → `getdesign apps add <id> --why "…"`, `getdesign scrape <url>` (bibliothèque de composants, site d'un studio), `bank_search` par MCP. Si le réseau de la session bloque l'App Store ou les sites (sessions cloud), lance le téléchargement sur la machine de l'utilisateur (Remote Control) et range les fichiers dans `design/research/refs-<date>/`.
2. **Regarde au moins 3 captures** de l'élément chez les meilleurs (planche contact, image par image) à côté de la capture de la zone. Pas de nom cité sans capture vue.
3. Remplis la fiche :
   - **Refs regardées** : `- [x] chemin/capture.jpg : ce que j'y prends` (au moins 3, chemins réels) ;
   - **Pattern retenu** : la mécanique empruntée, transposée à la base actuelle (mêmes couleurs, polices, langage géométrique : on ne change pas de direction) ;
   - **Améliorations** : 3 à 5, priorisées (les P1 mesurées d'abord), chacune concrète et chiffrée (« précédent/suivant en 20 px atténués aux bords, play 68 px »). Marque `[appliquée]` celles que tu fais — **au moins la première, par défaut** — et `[proposée]` les autres.

## 3. Appliquer
- Le retour de l'utilisateur, pleinement : « plus grand » veut dire franchement plus grand.
- Plus les améliorations `[appliquée]` de la fiche (hiérarchie, espacement, point focal, micro-interactions).
- Si le retour casserait un flux de `ux.json` (un geste de plus sur le job n° 1, une cible trop petite pour le contexte, du texte à lire en conduite), dis-le à l'utilisateur et propose la version qui respecte les deux ; s'il maintient, mets à jour le flux (`getdesign ux flux add`, même id) plutôt que de le laisser échouer en silence.
- Garde tout ce qu'il n'a pas remis en cause ; ne défais jamais un retour précédent. Reste dans les tokens ; si la direction évolue (nouvelle couleur), mets à jour `:root` et dis-le.
- Charge le savoir-faire du sujet, et seulement celui-là : `design-savoir-faire/mise-en-page.md` (composition), `mouvement.md` (micro-interactions), `typographie.md`, `couleur.md`, `finitions.md`, `anti-slop.md` ; une technique précise : `externes/INDEX.md`.

## 4. Visual QA par captures
```bash
getdesign qa design/work/vN+1/ecran.html
getdesign qa design/work/vN+1/ecran.html --note "ce que j'ai vu et corrigé"
getdesign focus valider design/work/vN+1/ecran.html   # fiche remplie, fichier modifié depuis le focus
getdesign ux jouer design/work/vN+1/ecran.html        # l'itération ne casse aucun flux (gestes, cibles, contexte)
getdesign qa valider design/work/vN+1/ecran.html      # refusée aussi si le focus est incomplet
```
Regarde chaque capture à côté des refs de la fiche : l'élément tient-il la comparaison ? Sinon, une passe de plus. Relance `getdesign focus` sur le nouveau fichier si tu veux mesurer l'après (les points appliqués doivent avoir disparu du diagnostic).

## 5. Enregistrer et dire
- Version du Studio : `getdesign iterate <version> "<retour tel quel>" --file design/work/vN+1/ecran.html --by claude`. **Refusé sans focus rempli** ; `--sans-recherche "raison"` seulement pour une correction purement technique (bug, texte), jamais pour un retour de design.
- Dis à l'utilisateur, en 3 à 5 lignes : le retour appliqué, ce que tu as pris à qui (refs), les améliorations appliquées, et les `[proposée]` qu'il peut accepter d'un mot. Montre l'avant/après de la zone.
- Décision durable (« jamais de doré ») → `rules.md` → « Règles du projet ». Pattern exceptionnel → `getdesign bank add` pour les projets suivants.

Gemini (`getdesign iterate "<retour>"` sans `--file`, bouton « Itérer » du Studio) reste possible pour une itération rapide sans focus : il reçoit le contexte, la version actuelle et les retours précédents.

## Version finale
Quand l'utilisateur dit que c'est bon : `getdesign adopt <version> vN.html --direction`, puis `getdesign components`, puis `design-apply` pour l'implémenter. Propose de garder la version dans la bibliothèque (`getdesign library save <version> vN.html`) et d'extraire 1 ou 2 éléments pour la banque s'ils sont exceptionnels.
