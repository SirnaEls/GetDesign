---
name: design-v1
description: En une seule commande, du contexte du projet à une v1 de niveau produit — un prototype complet, cliquable, mobile d'abord, avec du vrai contenu, que l'utilisateur peut ouvrir sur son téléphone. Enchaîne brief, concept, recherche (barre de niveau = écrans des meilleures apps publiées + matière hors catégorie), rendu par Claude Code, une critique Gemini, une passe de finition, l'enregistrement dans le Studio. À utiliser quand l'utilisateur veut « une app », « un proto », « la v1 », ou démarre un projet ; ne lui demande ni captures ni références.
---

# v1 en une passe

> **D'abord `/design-premium`.** Sa recherche sur vraies captures, son pack (benchmark, tokens verrouillés, chorégraphie, primitifs, interdits) et sa boucle `getdesign qa` priment sur les étapes ci-dessous quand elles diffèrent.

L'objectif : qu'en ouvrant la v1, l'utilisateur se dise « c'est ça, maintenant on itère », pas « c'est propre mais pas waouh ». Ce qui manquait aux anciennes v1 n'était pas l'idée : c'était le **niveau produit** (navigation, élément persistant, images, matière, transitions, contenu vivant) et la **complétude** (une app qu'on manipule, pas un écran). Les itérations v2, v3… servent ensuite à affiner le goût, pas à rattraper le niveau.

Tu fais tout, sans t'arrêter pour demander, sauf si le brief est vide et qu'aucun document ne dit ce qu'est le produit (alors : `/design-brief`, puis reprends ici). Tiens l'utilisateur au courant en une ligne par étape.

## 1. Contexte (5 min)
`design_context` (ou lis `design/brief.md`, `vision.md`, `parcours.md`, `cahier-des-charges.md`, `rules.md`, `taste.md`, et le code de l'app s'il existe : ses données réelles, ses images, ses écrans). Liste les écrans du parcours principal et le contenu réel disponible (noms, images, textes, données d'API publiques).

## 1 bis. Besoins d'abord (10 min)
Si `getdesign ux` n'est pas vert : `/design-ux`, en version courte. Le job n° 1 et 1 ou 2 autres, les contextes d'usage réels et ce qu'ils interdisent (mains, yeux, attention), la hiérarchie des écrans clés (voir en 1 s, une action principale), et au moins un flux testable par job prioritaire, avec son budget de gestes. Tout le reste (concept, recherche, rendu) se pose sur ces flux.

## 2. Concept court (10 min)
Si `concept.md` est vide : `/design-concept`, en version courte. L'idée en une phrase, la version à battre (les **clichés du sujet**, pas les codes produit), le moment signature, 8 qualités. Une seule règle : le concept sera porté au niveau des meilleures apps, il ne remplace pas ce niveau.
Puis `getdesign concept check` : il compare le concept à ceux déjà produits par getdesign sur d'autres projets et cherche les clichés du sujet (couleurs, motifs, palette des tokens). S'il signale une ressemblance, change l'idée, pas seulement les mots.

## 2 bis. Archétype et moment signature (5 min)
- `getdesign archetype` : si le produit relève nettement d'un archétype (outil quotidien dense → `atelier-dense` ; média, image, mouvement → `immersif-media`), active-le : `getdesign archetype use <id>`. Sinon, n'en mets aucun : getdesign n'impose pas d'esthétique. Le pack actif (tokens visuels, motion, interdits, primitifs codés) arrive par `design_context` ou `getdesign pack` ; compose avec ses primitifs au lieu de réinventer boutons, listes et états.
- Le moment signature du concept devient une spec, au plus 1 par flux clé de `parcours.md` :
  `getdesign signature add --flux "<parcours>" --declencheur "…" --mecanique "<quoi bouge, de où à où>" --physique "<ressort ou cubic-bezier + ms>" --reduced "<fallback>"`.
  Refusé si la physique est un adjectif ou `ease`. Rien d'autre ne bouge de façon démonstrative.

## 3. Recherche (20 à 30 min)
`/design-research`, dans cet ordre :
1. **Barre de niveau produit** (passe 1 bis) : `apps_search` sur 3 ou 4 requêtes (la catégorie, puis les usages voisins qui font le même geste au plus haut niveau), `apps_add … use: true` pour 4 à 8 apps choisies sur leurs écrans. Regarde-les vraiment. Extrais 1 à 3 éléments par app (`bank_add_item`).
2. **Matière** : 4 à 6 sites hors catégorie et 2 références de domaine (scrape, tri, éléments).
3. **Contenu réel** : images (`getdesign assets add`), textes et données (API publiques, données du projet). Jamais de lorem, jamais de visages dessinés.
4. `analysis.md` : par écran, le niveau produit (ce que fait la barre) et la singularité (ce que la matière apporte).
`getdesign research` doit passer au vert.

## 4. La direction (5 min)
Écris la lecture (`design/work/lecture.json`, voir `/design-craft`) en répondant à deux questions :
- **Quel est le niveau de la barre ?** Navigation, élément persistant, images, matière, transitions, contenu vivant : ce que la v1 fera AU MOINS aussi bien.
- **Qu'est-ce qui la rend à nous ?** L'idée du concept traduite en UN système visible partout. Forme du raisonnement, pas une solution : « l'unité de contenu la plus forte du produit (une personne, un lieu, une œuvre, une séance…) porte une variable visuelle (teinte, matière, rythme, typographie) qui se propage à tout l'écran ; l'écran clé montre ce contenu vivant au lieu d'un compteur ». Trouve TA variable dans le brief et le concept de CE projet : n'en reprends aucune d'un projet précédent (`getdesign concept check` le vérifie).
Lis `design-savoir-faire/niveau-produit.md`, `anti-slop.md` et le fichier du point fort de la direction.

## 5. Le prototype complet (le gros du temps)
Un seul fichier HTML autonome, mobile d'abord (390 px), qui s'ouvre sur un téléphone :
- **Les flux de `ux.json` jouables** : chaque écran porte son `data-screen`, chaque contrôle un nom (texte ou `aria-label`), chaque mode de contexte s'ouvre comme dit dans `--activer`, le succès de chaque flux est visible. Le chemin du job n° 1 tient dans son budget.
- **Tous les écrans du parcours principal** avec la navigation réelle entre eux, l'élément persistant, les feuilles, les états (vide, aucun résultat, chargement si utile).
- **Tout le contenu réel** : la liste complète (pas 6 lignes d'exemple), les vraies images en base64 ou servies par `/design/assets/`, des textes vrais. Une recherche qui marche sur ce contenu.
- **Les interactions qui font « app »** : appui, transitions continues (l'objet touché devient l'écran suivant), glisser, élément persistant qui se pilote au pouce, retour, toast, haptique légère, `prefers-reduced-motion`.
- **Les codes de la barre**, rendus dans NOTRE système (couleur, typo, matière, signature).
- Le moment signature, réellement joué : `data-signature="<id>"` sur l'élément animé, `data-signature-trigger="<id>"` sur son déclencheur ; en `prefers-reduced-motion`, le fallback de la spec (aucun déplacement).
- **Les 3 cas limites, marqués** : `data-cas="titre-long"` (l'intitulé le plus long de tes vraies données ; s'il est rempli en JS, `data-cas-texte="…"` le donne à `check`), `data-cas="vide"` (une phrase utile + une action), `data-cas="erreur"` (ce qui s'est passé, quoi faire, `role="alert"` ou bouton de reprise). `getdesign check` les mesure même s'ils sont cachés.
Écris-le dans `design/work/` (jamais `/tmp` : une autre session doit pouvoir le reprendre), avec ses fichiers voisins (`design/work/data/`…). Puis contrôle-le :
```bash
getdesign check design/work/prototype-v1.html --parcours   # charge, joue le parcours, capture chaque état
getdesign lint design/work/prototype-v1.html               # couleurs, polices, rayons, espacements hors tokens
getdesign ux jouer design/work/prototype-v1.html           # chaque flux, geste par geste, dans son contexte (déjà inclus dans --parcours)
```
Une erreur UX (geste en trop, cible trop petite pour le contexte, champ à taper en conduite, succès non atteint) passe AVANT toute finition visuelle : un rendu beau qui rate son job n° 1 n'est pas une v1.
Corrige tout ce qui est bloquant ou en erreur (écrans actifs en double, texte sous la barre, cibles < 44 px, débordement, contraste, reduced-motion) AVANT la critique : `getdesign critique` refuse un rendu cassé. Regarde les captures des états (`design/work/check/`), pas le code.

## 6. Enregistrer, critiquer, finir (15 min)
```bash
getdesign propose "Prototype complet v1 : <produit>" --file design/work/prototype-v1.html --screen "Prototype" --covers "<écrans du parcours qu'il contient>" --by claude --reading design/work/lecture.json
getdesign critique <version> --parcours   # Gemini, quelques centimes : chaque état joué, face aux écrans d'apps de la barre
```
Corrige tout ce que le critique relève et tout ce que le test du niveau produit (`niveau-produit.md`) fait tomber : `getdesign iterate <version> "Corrections : …" --file design/work/prototype-v1b.html --by claude`. Une deuxième critique seulement si la note face aux références reste sous 7.

Puis la **passe de finition, à part et prouvée** (les 10 % qui font le haut de gamme) :
```bash
getdesign finition start design/work/prototype-v1c.html   # copie de v1b : garde la version « avant »
# retire ce qui ne justifie pas sa présence : conteneurs redondants, bordures, ombres, texte superflu, décor ;
# règle alignements optiques, états (survol, focus, pression), cas limites. Pour CHAQUE retrait :
getdesign finition coupe --type conteneur|bordure|ombre|texte|decor|animation --quoi "…" --pourquoi "…"
getdesign finition valider   # refusée sans 3 coupes vérifiées dans le code, sans les 3 cas limites, avec un interdit de l'archétype
getdesign iterate <version> "Passe de finition : <coupes>" --file design/work/prototype-v1c.html --by claude
```
Ne conclus jamais que le premier jet est déjà fini : si `valider` refuse, retire encore.

Après chaque étape : `getdesign status --note "<ce qui est fait, ce qui reste>"`, pour qu'une autre session reprenne sans enquête.

## 7. Livrer
Donne à l'utilisateur, en quelques lignes : un lien ou un fichier qu'il ouvre sur son téléphone (Artifact si l'environnement le permet, sinon le fichier HTML), 3 ou 4 captures mobiles, les flux UX joués (gestes / budget), l'idée en une phrase, ce qu'on peut tester, les notes du critique et ce qui reste. Puis : « on itère à partir de là » (`/design-iterate`).

## Garde-fous
- Les exemples de ce skill et du savoir-faire montrent une forme de raisonnement, jamais une solution à reprendre. Si ta direction ressemble à un exemple, à un projet précédent ou au premier cliché du sujet (pour une app religieuse : or, vert, motifs géométriques), recommence-la.
- Pas d'étiquettes mono entre crochets (« [ LECTURE ] », « [01] ») : c'est le tic le plus reconnaissable des maquettes générées.
- Ne demande pas de captures à l'utilisateur : la barre de niveau, c'est ton travail.
- On s'inspire des principes, des mesures et des techniques ; jamais de copie de code, de visuels, de logos ni de textes d'une app ou d'un site.
- Les règles du projet (`rules.md`) passent avant ce skill, sauf une règle qui interdirait un code produit de base (verre d'une barre flottante, mini-lecteur, grandes images) : signale-la à l'utilisateur et propose de l'assouplir au lieu de rendre une maquette.
