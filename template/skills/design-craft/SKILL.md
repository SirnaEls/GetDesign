---
name: design-craft
description: Rend toi-même (Claude Code, sans coût d'API) UNE direction d'écran au niveau des meilleurs sites de la banque, en plusieurs passes de finition où tu compares ta capture aux références de niveau, puis l'enregistre dans le Studio. Voie par défaut pour une v1 premium ; Gemini sert de critique externe (getdesign critique) et, en option, d'explorateur d'une direction alternative (design-compare).
---

# Atelier : une direction, travaillée jusqu'au niveau des références

Trois propositions moyennes valent moins qu'une seule poussée au bout. Ici, c'est toi qui fais le rendu (aucun appel API : ça passe par l'abonnement de l'utilisateur), et tu ne le présentes que lorsqu'il tient, posé à côté des meilleures références trouvées par la recherche.

## Avant de commencer
1. `getdesign ux` au vert (`/design-ux` : jobs, contextes, flux à budget de gestes), `design/concept.md` rempli (`/design-concept`) et `getdesign research` au vert (`/design-research`). Sans ça, tu rends la version à battre, pour personne en particulier.
2. Lis tout : `concept.md`, `vision.md`, `rules.md`, `design/taste.md` (goût de CE projet), les fiches de la banque citées dans le moodboard (`bank_get` via le MCP ou `getdesign bank show <id>`), et regarde les captures des références hors catégorie.
3. `getdesign critique --refs` : la liste des 2 ou 3 images de référence de niveau (d'abord des écrans d'apps publiées, puis un site hors catégorie). Ouvre-les (Read). C'est la barre. Pas un style à copier : un niveau d'exécution (typographie, rythme, matière, détails, mouvement) et, pour une app, un niveau produit (navigation, élément persistant, images, transitions). Si la barre ne contient aucune app publiée, fais d'abord `getdesign apps search` puis `apps add --use` (voir `/design-research`, passe 1 bis).

## Savoir-faire (chargé à la demande)
Le skill `design-savoir-faire` contient le métier : typographie, couleur, mise en page, mouvement, images, mobile, finitions, CSS moderne, anti-slop. Ne lis pas tout. Avant la v1 : `niveau-produit.md` (pour une app, toujours), `anti-slop.md`, plus le fichier du point fort de ta lecture (par exemple `typographie.md` pour une direction portée par la typo). À chaque passe : le fichier du domaine où tu as listé le plus d'écarts, ou ceux que le critique nomme dans `domaines_faibles`. Pour une technique pointue (ScrollTrigger, ressorts, shader, audit d'accessibilité), regarde `externes/INDEX.md`.
Choisis les vraies ressources avec le MCP `getdesign` : `fonts_search` (fontes, axes, écritures), `icons_search` (un jeu d'icônes SVG), `color_check` (contrastes, rampe OKLCH, sombre), `images_search` (photos libres si le projet n'en a pas).

## Écrire la lecture (5 minutes, pas plus)
Dans `design/work/lecture.json` : `famille`, `these`, `structure.archetype`, `palette`, `typo`, `matiere`, `mouvement`, `signature`, `moment_signature` (comment l'écran le met en scène), `emprunts` (2 à 4 éléments MESURÉS de la banque : ce que tu leur prends, comment tu le transposes), `loin_de_la_version_a_battre`. Choisis la famille librement ; ne t'enferme pas dans la dernière utilisée sur le projet.

## v1 : rendu
**Pour une app, la v1 par défaut est un prototype complet, pas un écran.** Un seul fichier HTML autonome qui contient tous les écrans du parcours principal (accueil, recherche, liste, détail, écran clé), la navigation, l'élément persistant (lecteur, panier…), les feuilles et les transitions entre eux, avec du vrai contenu (toutes les entrées réelles : les 114 sourates, les 8 voix, les vrais produits…). L'utilisateur juge une app en la manipulant, pas sur une capture d'accueil. Un écran seul seulement s'il le demande (« l'écran X »).
Un seul fichier HTML autonome (`design/work/<ecran>-v1.html`) :
- `<link rel="stylesheet" href="/tokens.css">`, variables dans `:root`, vraies images `/design/assets/…`, vraies données du brief (jamais de lorem).
- Typographie réelle : une vraie paire de polices (Google Fonts ou système assumé), une échelle tranchée, des interlignages et approches réglés au pixel, chiffres tabulaires où il faut.
- Rythme : une grille, des marges généreuses ou au contraire serrées par choix, pas les espacements par défaut.
- Matière : grain, lumière, profondeur, texture ou papier si la lecture le dit. Pas de dégradé violet, pas de cartes arrondies posées en grille par réflexe, pas d'emojis en guise d'icônes.
- Mouvement : une entrée orchestrée (décalages, courbes `cubic-bezier` mesurées dans la banque), le moment signature animé, `prefers-reduced-motion`.
- Mobile d'abord si la demande dit 390 px ; cibles ≥ 44 px, contrastes AA.

Contrôle, puis enregistre :
```bash
getdesign check design/work/<ecran>-v1.html --parcours   # bloquant ou erreur : corrige d'abord
getdesign lint design/work/<ecran>-v1.html               # tout hors tokens est une décision à justifier ou à corriger
getdesign ux jouer design/work/<ecran>-v1.html           # les flux de ux.json passent dans leur budget et leur contexte (inclus dans --parcours)
getdesign propose "<la demande de l'écran>" --file design/work/<ecran>-v1.html --screen "<Écran>" --by claude --reading design/work/lecture.json
```
La commande crée la version, fait la capture et des images pendant l'animation d'entrée (`claude-1.t0150.jpg`, `.t0600`, `.t1200`, `.t2400`).

## Passes de finition (au moins 2)
À chaque passe :
1. Ouvre la capture (`design/versions/<id>/<fichier>.png`) et les images d'animation, puis les références de niveau. Si le MCP `playwright` est là, ouvre aussi le fichier à 390 px et à 1440 px et déclenche les interactions : une capture fixe ne montre ni les survols ni les transitions. Compare honnêtement : posée à côté, la tienne tient-elle ? Note-toi de 1 à 10 sur « niveau face aux références » et liste 3 à 6 écarts précis (« titres trop sages : la réf. tient un 120 px serré à -4 % », « aucune matière », « l'entrée arrive d'un bloc »).
2. Lis le fichier de `design-savoir-faire` du domaine le plus faible, puis corrige TOUS les écarts dans un nouveau fichier, sans changer de direction : rends-la plus elle-même, pas plus sage.
3. Enregistre-la comme itération :
   ```bash
   getdesign iterate <version> "Passe de finition : <les écarts corrigés>" --file design/work/<ecran>-v2.html --by claude
   ```
   La base est la dernière itération (sinon ta v1) ; `--from v3` pour repartir d'une autre. Chaque itération est capturée avec ses images d'animation.
Avant la dernière passe, fais le test du niveau produit de `niveau-produit.md` (pour une app), le contrôle de `anti-slop.md` et le test du miroir de `finitions.md`.
Arrête quand ta note est ≥ 8 et qu'il ne reste aucun écart net ; sinon, 4 passes au plus, puis présente en disant honnêtement ce qui manque encore.

**La dernière passe est une passe de soustraction prouvée**, à part des corrections : `getdesign finition start <fichier>`, retire (conteneurs redondants, bordures, ombres, texte superflu, décor), note chaque retrait (`getdesign finition coupe --type … --quoi "…"`), règle alignements optiques et états interactifs, vérifie les 3 cas limites (`data-cas="titre-long|vide|erreur"`), puis `getdesign finition valider`. Refusée sans 3 coupes vérifiées dans le code : alors retire encore, ne plaide pas que c'est déjà fini.

Si un archétype est actif (`getdesign archetype`), compose avec ses primitifs (`design/archetype/primitives.html`) et respecte ses interdits : `getdesign lint` les vérifie. Le moment signature suit sa spec (`getdesign signature`) et porte `data-signature` / `data-signature-trigger`.

Si la clé Gemini est là, tu peux faire juger par un œil extérieur (quelques centimes) :
```bash
getdesign critique <version>            # note banal, premium et « face aux refs », écarts listés
getdesign polish <version> --passes 2   # ou laisse Gemini faire critique → itération en boucle
```
Ne présente jamais une version que le critique classe sous le seuil sans le dire.

## Présenter
Dis à l'utilisateur, en quelques lignes : la lecture en une phrase, le moment signature, ce que chaque passe a corrigé, ta note face aux références et ce qui manque encore. Il voit tout dans le Studio (Propositions : la version, ses itérations, les images de l'animation). Ensuite, ses retours passent par `/design-iterate`.

Si l'utilisateur veut explorer plusieurs pistes, fais 2 directions dans le même `propose` (`--file a.html --file b.html`), chacune avec sa lecture, ou lance `/design-compare` (Gemini, coût estimé avant).
