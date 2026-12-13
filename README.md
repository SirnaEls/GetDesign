# getdesign

Un design system de qualité qui vit **dans le repo** de ton app, que l'IA comprend et respecte pendant que tu continues à coder les features.

- **`design/`** : brief, vision, cahier des charges, parcours, moodboard, tokens, règles anti-slop, composants, versions.
- **16 skills Claude Code** que Claude charge selon le besoin, dont **`design-savoir-faire`** : le métier en fichiers courts lus au besoin (typographie, couleur, mise en page, mouvement, images, mobile, finitions, CSS moderne, anti-slop). Des principes et des mesures avec des exemples dans plusieurs familles, jamais une esthétique imposée. Branché dans craft, iterate, review et la critique Gemini (qui nomme ses `domaines_faibles`, et la passe suivante reçoit le fichier du domaine).
- **Refontes** (`/design-refonte`) : repenser le produit entier plutôt que le repeindre (modèle mental, architecture, navigation, parcours réécrits, geste principal), puis 4 écrans clés cohérents et un prototype cliquable dans `design/refontes/<slug>/`. Une inspiration nommée (« esprit Endel », « esprit Spotify ») donne une énergie produit, jamais un look à copier.
- **Skills de design publics** (`getdesign skills add all`, fait par `init`) : environ 300 skills gratuits (MIT, Apache 2.0, CC BY 4.0) issus de 40 dépôts GitHub : Anthropic frontend-design, Impeccable, UI UX Pro Max, Taste, Emil Kowalski, GSAP, Vercel web-design-guidelines, Addy Osmani web-quality, AccessLint, Refactoring UI et autres livres (wondelai), Bencium, Three.js, Motion/Lottie/Rive, Google Stitch, color-expert (OKLCH), Apple HIG et Material 3, Dembrandt, Owl-Listener designer-skills (lois UX, critique, recherche), Mobbin, shadcn, extraction de design system (designlang, anydesign). Rangés en bibliothèque (`.claude/skills/design-savoir-faire/externes/`, ignorée par git) : ils ne se déclenchent pas seuls et se lisent comme des points de vue ; `--actifs` les installe comme skills à part entière.
- **MCP de rendu** : dans le serveur `getdesign`, `fonts_search` (catalogue Google Fonts, axes, écritures dont l'arabe), `icons_search` (Iconify, SVG réels), `images_search` (Openverse, ou Unsplash avec une clé gratuite), `color_check` (contraste WCAG et APCA, rampe OKLCH, sombre). `init` ajoute aussi Playwright, Chrome DevTools et Context7 ; `getdesign mcp list` montre le catalogue (Magic UI, shadcn, Storybook, Penpot, Figma, Stitch, et Mobbin payant en option avec `--mobbin`).
- **Un Studio local** (`getdesign studio`) (`localhost:4321`, sans backend externe) qui se rafraîchit en live quand Claude modifie `design/`.
- **UX d'abord** (`/design-ux`) : avant tout visuel, pour qui, pour faire quoi, dans quelle situation et en combien de gestes. Jobs (« Quand…, je veux…, pour… »), contextes d'usage (mains, yeux, attention, environnement) transformés en seuils mesurés (cibles, texte, actions visibles, saisie interdite, portée du pouce), hiérarchie de chaque écran (voir en 1 s, une action principale), flux testables à budget de gestes. `getdesign ux jouer` (et `check --parcours`) joue chaque flux dans Chrome sur le rendu ; la critique Gemini dit s'il sert les besoins et liste les frictions. Page « Besoins & parcours » dans le Studio.
- **Concept d'abord** (`/design-concept`) : l'idée, le territoire, le moment signature et « la version à battre » (ce qu'un simple prompt donnerait), avant toute recherche.
- **v1 en une passe** (`/design-v1`) : du contexte du projet à un prototype complet, cliquable, mobile d'abord, au niveau d'une vraie app de 2026 : recherche avec barre de niveau produit, rendu par Claude Code, critique Gemini, finition, Studio. Sans fournir de captures.
- **Barre de niveau produit** (`getdesign apps search|add`, outils MCP `apps_search` / `apps_add`) : écrans réels des meilleures apps publiées, App Store (API publique, sans clé) et Google Play, rangés dans la banque avec note et avis, copiés dans le moodboard et utilisés par le critique comme références de niveau. `getdesign research` en exige 4.
- **Recherche autonome** (`/design-research`) : à partir du seul contexte, Claude Code cherche sur le web des sites et apps à l'UI exceptionnelle, surtout **hors catégorie** (Awwwards, Godly, Siteinspire, Apple Design Awards, Mobbin…), les **scrape** dans un Chrome headless (captures héros, sections et mobile ; typo réellement rendue et son échelle ; couleurs pondérées ; rayons, espacements ; transitions et animations avec durées et courbes ; GSAP, Lenis, Three.js, Lottie…), trie, et en extrait des éléments mesurés (composant, mise en page, mouvement, typo, palette, matière, principe). Tu n'as pas à fournir de références. `getdesign research` refuse un moodboard sans concept ou sans références hors catégorie.
- **Banque de design partagée entre projets** (`~/.getdesign/bank`) : les sites et éléments gardés, réutilisés par les projets suivants. Onglet Banque du Studio, CLI `getdesign scrape` / `getdesign bank`, et **serveur MCP local** (`getdesign mcp`, installé dans `.mcp.json`) pour que Claude Code la consulte et la remplisse directement.
- **Seuil qualité** : la critique juge chaque proposition contre le concept et la version à battre ; elle est refaite si elle est banale (≥ 4/10), pas au niveau premium (< 7/10) ou pas meilleure qu'un prompt à froid.
- **Atelier** (`/design-craft`, `getdesign propose`, `critique`, `polish`) : Claude Code rend lui-même une seule direction (sans coût d'API) et la pousse en plusieurs passes de finition, en comparant sa capture aux références de niveau de la banque. Le critique Gemini juge aussi « face aux refs », et les captures montrent l'animation d'entrée (`--frames`).
- **Itérations v2, v3, v4…** (`/design-iterate`, `getdesign iterate`, bouton « Itérer » du Studio) : sur la direction choisie, chaque retour donne une version de plus qui garde tout le reste et cumule tes décisions, jusqu'à la version finale. Claude Code peut écrire l'itération lui-même, sans coût d'API.
- **Qui fait quoi** : Claude Code fait la recherche, le rendu et les finitions (abonnement, sans API). Gemini est le critique externe face aux références de la banque et, en option, l'explorateur d'une direction alternative (`compare`, 1 direction par défaut, qui doit s'écarter de celle de l'atelier).
- **Plusieurs directions Gemini (`--directions 3`)** : Gemini lit le contexte trois fois de suite, et chaque direction doit s'écarter des précédentes (familles de design pas encore prises, température qui monte, palette et police différentes), puis la rend en HTML, capturée. Un juge de divergence refait un rendu trop proche d'un autre. Le juge critique sans fusionner ; tu gardes ou rejettes, puis `getdesign fuse` combine seulement ce que tu as choisi.
- **Coût maîtrisé** : Gemini 4 Neon par défaut partout (les modèles Flash rendent trop moyen), Gemini 4 Carbon en option pour les rendus ou partout, Hydrogen ou Flash si tu veux dépenser moins, réglables dans le Studio. Coût estimé avant chaque comparaison, coût réel après, plafond facultatif.
- **Plusieurs familles de design, pas un style unique** : minimal, éditorial, brutaliste, chaleureux, premium sombre, ludique, dense et technique, organique (et les tiennes). Chaque lecture choisit sa famille ; les règles de la famille servent de garde-fous au rendu.
- **Goût appris, sans enfermement** : chaque Garder / Rejeter, avec une phrase de raison, nourrit `design/taste.md` (propre au projet, rangé par famille). La dernière direction l'ignore toujours pour explorer une autre famille.
- **Bibliothèque partagée** (`~/.getdesign/library`) : écrans, patterns et palettes validés, rangés par famille et par écran, réutilisables d'un projet à l'autre.
- **Critique visuelle avant présentation** : chaque proposition est jugée seule, contre sa propre lecture ; une proposition banale est refaite une fois, sans être rapprochée des autres.
- **Vue projet** : la page d'accueil du Studio montre la vision, la direction retenue (famille, palette, polices), chaque écran du parcours avec son choix final et sa raison, les références clés et ce qu'il reste à décider. Les versions sont rangées par écran.
- **Le choix devient l'app** : choisir une proposition et « en faire la direction du projet » reporte sa palette, sa typo et ses polices dans `tokens.json` (annulable) ; `getdesign components` en extrait les composants. Couleurs, Typo et Composants montrent alors les vraies valeurs de l'app.
- **Banc d'essai à l'aveugle** : getdesign contre un prompt à froid, même modèle, vote sans connaître l'origine, score cumulé.
- **Import de références** : un lien Behance, Dribbble, Mobbin, Godly ou de n'importe quel site devient une entrée du moodboard avec image, titre et couleurs dominantes.
- **L'app consomme les mêmes tokens** : `design/build/tokens.css`, `tailwind.css` (Tailwind v4) ou `tokens.ts`.

Zéro dépendance. Node 20+.

## Installation dans une app

```bash
# depuis la racine de ton app
node /chemin/vers/getdesign/bin/getdesign.js init
# ou directement depuis GitHub (repo privé : il faut que ton git soit authentifié sur GitHub) :
npx github:SirnaEls/getdesign init
```

`init` crée `design/`, copie les skills dans `.claude/skills/`, récupère les skills de design publics (`--no-skills` pour s'en passer), ajoute une section Design à `CLAUDE.md`, `.env` au `.gitignore`, et un script `npm run design`. Rien d'existant n'est écrasé dans `design/`.

Pour avoir la commande partout : `cd getdesign && npm link`, puis `getdesign …` dans n'importe quel projet.

## Clé API et modèles

getdesign fonctionne avec **Gemini seul**. Dans le `.env` de l'app :

```
GEMINI_API_KEY=...
```

Clé sur [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Vérifie-la avec `getdesign doctor` (aucun token consommé). Aucune clé Claude ou GPT n'est demandée.

Réglages dans `design/design.config.json` (aussi modifiables dans la page Propositions du Studio) :

```json
"providers": ["gemini"],
"models": { "gemini": "gemini-4-neon", "geminiPro": "gemini-4-carbon", "judge": "gemini" },
"generation": { "directions": 3, "pro": "off", "effort": "high", "maxCostUsd": null, "timeoutMinutes": 15 }
```

- `models.gemini` : le modèle utilisé partout (défaut : Gemini 4 Neon). `models.geminiPro` : le modèle puissant, utilisé seulement si `generation.pro` vaut `"render"` (rendus et fusion) ou `"all"` (partout).
- `generation.directions` : nombre de directions par comparaison (3 par défaut, 2 à 6).
- `generation.maxCostUsd` : plafond. Au-dessus, `compare` refuse sans `--yes`, et le Studio demande confirmation.
- `generation.temperatures` : températures des lectures, `[1.0, 1.35, 1.7]` par défaut (Google recommande de ne pas descendre sous 1.0).
- `generation.divergence` : `"retry"` (défaut), `"flag"` ou `"off"` ; `divergenceThreshold` : 7 sur 10.
- `effort` devient le niveau de réflexion de Gemini (`low`, `medium`, `high`).
- `pricing` : corrige un prix si Google le change, ex : `{ "gemini-3.8-flash": { "in": 0.75, "out": 3.75 } }` (dollars par million de tokens, réflexion comprise).

Prix intégrés (décembre 2026, par million de tokens, entrée / sortie) : 3.5 Flash-Lite 0,30 / 2,50 $ ; 3.8 Flash 0,75 / 3,75 $ (1,50 / 7,50 $ à partir du 1er janvier 2027, appliqué automatiquement) ; 4 Hydrogen 1,50 / 7,50 $ ; 4 Neon 3 / 15 $ ; 4 Carbon 4 / 20 $.

Pour réactiver Claude ou GPT plus tard : `"providers": ["gemini", "claude"]` et leur clé (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`). On revient alors à une direction par fournisseur.

### Comment 3 directions d'un même modèle restent différentes

Un seul modèle, interrogé trois fois avec le même contexte, retombe sur la même idée. Ce qui l'en empêche, sans lui imposer de personnalité :

1. **Lectures séquentielles** : la 2e direction voit la 1re (structure, ancrages, palette, police de titres), la 3e voit les deux, et chacune doit proposer une autre lecture défendable. Même famille, même archétype, mêmes ancrages, même palette ou même police = relance.
2. **Familles imposées en liste courte** : à partir de la 2e, la direction choisit sa famille parmi 3 familles pas encore prises, tirées au hasard. Le choix dans la liste reste le sien.
3. **Température qui monte** : 1.0, 1.35, 1.7. La dernière direction est aussi la piste d'exploration (elle ignore le goût appris).
4. **Juge de divergence** : il regarde les captures côte à côte ; si deux rendus se ressemblent (≥ 7/10), le plus tardif est refait une fois en gardant sa lecture.

## Commandes

| Commande | Rôle |
|---|---|
| `getdesign init [dossier]` | Installe le framework dans une app |
| `getdesign studio [--port 4321]` | Lance le Studio (ouvre le navigateur). Un seul Studio pour toutes tes apps : lancé depuis le dossier d'une app, il l'enregistre et l'ouvre ; si un Studio tourne déjà, il lui confie ce projet au lieu d'en lancer un 2e. Si le port est pris par autre chose, prend le port libre suivant. À lancer dans un terminal à part (il l'occupe tant qu'il tourne) |
| `getdesign projects` | Liste les projets du Studio. `projects add <dossier> [--name …] [--init]`, `projects rename <id> "Nom"`, `projects remove <id>` (ne supprime aucun fichier) |
| `--project <id>` | Avec n'importe quelle commande (`compare`, `tokens`, `research`…) : vise ce projet depuis n'importe quel dossier |
| `getdesign tokens` | Régénère `design/build/` depuis `tokens.json` |
| `getdesign compare "<demande>"` | 1 direction Gemini alternative à l'atelier du même écran (`--directions 3` pour plus) : lectures divergentes, rendus, captures, juge de divergence, critique. Coût estimé affiché avant (`--directions 3`, `--pro render\|all\|off`, `--yes`, `--label`, `--no-judge`, `--no-images`, `--no-diverge`, `--no-capture`) |
| `getdesign iterate [version] "<retour>"` | Version suivante (v2, v3…) de la direction choisie ; `--from gemini-2`, `--file v.html --by claude` pour enregistrer une itération écrite par Claude Code |
| `getdesign check [version\|fichier.html] [--parcours]` | Contrôle automatique dans Chrome. Garde-fou bloquant : erreurs JS et console, ressources du prototype en 404, page vide, texte d'erreur affiché. Puis comportement d'app : un seul écran actif, aucun texte masqué pour de bon par une barre flottante, cibles ≥ 44 px, pas de défilement horizontal, contraste mesuré sur les pixels du rendu, `prefers-reduced-motion` respecté. `--parcours` joue le prototype (onglets, boutons, écrans de `parcours.md`), capture chaque état et le contrôle aussi. Code 1 s'il reste une erreur |
| `getdesign ux` / `ux job\|contexte\|ecran\|flux add …` / `ux jouer [fichier\|version]` / `ux remove <type> <id>` | Couche UX (`design/ux.md` + `ux.json`) : jobs, contextes d'usage et leurs seuils, hiérarchie des écrans, flux à budget de gestes. `ux` dit ce qui manque avant de dessiner (code 1). `ux jouer` joue chaque flux dans Chrome : gestes contre budget (+1 par défilement), cibles et texte face au contexte, actions visibles, champ à taper interdit, nom accessible, action principale, succès atteint |
| `getdesign lint [version\|fichier]` | Couleurs, polices, rayons, espacements hors `tokens.json` (thèmes compris), avec la ligne et le token le plus proche ; règles CSS en double qui se contredisent ; tic des étiquettes entre crochets |
| `getdesign status [--note "…"]` | Reprendre sans enquête : dernière étape, fichier en cours, notes du critique et du contrôle, fichiers de `design/work/`, écrans couverts, ce qui reste ; `--note` laisse une note à la session suivante |
| `getdesign concept check` | Le concept ressemble-t-il à un concept déjà produit par getdesign sur un autre projet ? Clichés du sujet dans le concept et dans la palette (ex. or, vert, motifs géométriques pour une app religieuse) |
| `getdesign scrape <url>… --why "…" --circle hors-categorie` | Scrape une page dans Chrome headless et la range dans la banque (captures, typo, couleurs, mouvement, techniques) ; `--mood`, `--tags`, `--source`, `--use` |
| `getdesign bank` / `bank sites` / `bank search "<qualités>"` / `bank show <id>` / `bank add <site> --type … --name … --spec … --why … --transpose …` / `bank rate <site> --score 4` / `bank reject <site>` / `bank use <id>…` | Banque de design partagée entre projets |
| `getdesign mcp install [--mobbin]` / `getdesign mcp` | Ajoute le serveur MCP getdesign, Playwright, Chrome DevTools et Context7 au `.mcp.json` du projet (fait par `init`, jamais d'écrasement) / le lance (Claude Code s'en charge) |
| `getdesign mcp list` / `mcp add <id>… \| --free` | Catalogue des MCP de design ; `--free` ajoute tous les gratuits prêts sans compte ni clé |
| `getdesign skills` / `skills add <id>… \| all [--actifs]` / `skills update` | Catalogue des skills de design publics, récupération depuis GitHub, mise à jour |
| `getdesign estimate "<demande>"` | Coût estimé d'une comparaison, étape par étape, sans rien lancer |
| `getdesign fuse [version] --keep "structure:gemini-1,palette:gemini-3"` | Combine ce que tu as choisi (sans `--keep` : les propositions « Garder » du Studio) |
| `getdesign project` | Vue projet dans le terminal |
| `getdesign adopt <version> <fichier> [--direction]` / `direction revert` | Choix final d'un écran ; `--direction` reporte palette, typo et polices dans les tokens |
| `getdesign components [<version> <fichier>] [--force]` | Extrait les composants de la direction retenue dans `design/components/` |
| `getdesign taste` | Goût appris sur ce projet (`design/taste.md`) |
| `getdesign library` / `library family <nom>` / `library save <version> <fichier>` / `library add <id-ref> --family …` / `library use --family …` | Familles de design et bibliothèque de références partagée |
| `getdesign bench "<demande>"` / `bench --version <id>` / `bench vote <modèle> a\|b\|=` / `bench score` | Banc d'essai à l'aveugle contre un prompt à froid |
| `getdesign research` | Audit du moodboard : écrans couverts, pages marketing, apps d'origine, patterns, mouvement, images de contenu |
| `getdesign assets` / `assets add <url\|fichier> --role "…"` / `assets remove <id>` | Images de contenu réelles dans `design/assets/` |
| `getdesign doctor [--live]` | Vérifie les clés et les modèles configurés, sans rien générer. `--live` envoie une demande minuscule à chaque modèle pour détecter un quota ou un crédit épuisé |
| `getdesign refs` / `refs set <id> --kind screen --screen "Lecteur" --product "Pocket Casts" --verdict keep --pattern "…"` / `refs remove <id>` | Liste, qualifie ou retire des références du moodboard sans toucher `refs.json` à la main |
| `getdesign import <url\|fichier>…` | Ajoute des références au moodboard : image, titre, couleurs (`--capture`, `--no-capture`, `--url`, `--note`, `--tags`, `--force`) |

## Fiabilité : ne jamais critiquer un rendu cassé

- `getdesign critique` (et `polish`, et la critique de `compare`) contrôle d'abord le rendu dans Chrome. S'il ne se charge pas proprement (erreur JavaScript, console, ressource introuvable, page vide, « undefined » ou « Failed to fetch » à l'écran), la critique est refusée avant tout appel à Gemini, avec la raison. `--force` passe outre.
- `getdesign critique --parcours` joue le prototype et joint chaque état capturé (fiche, tiroir, lecteur…) : Gemini juge le parcours, pas seulement l'ouverture.
- `getdesign propose` et `iterate --file` copient avec le rendu les fichiers voisins qu'il charge (`data/`, images, sons). Un brouillon écrit dans `/tmp` est gardé dans `design/work/`, le dossier de travail du projet. `--covers "Accueil,Lecteur"` (ou les `data-screen` du HTML) dit quels écrans du parcours un prototype complet contient : ils ne sont plus « à explorer ».
- Les images d'animation identiques au même octet près ne sont plus gardées.
- Les skills ne donnent plus d'exemples de solutions tirées d'un projet précédent : des formes de raisonnement seulement, et `getdesign concept check` vérifie qu'un nouveau concept ne recycle pas un ancien.

## Design premium : vraies refs, pack concret, Visual QA par captures

Le seul critère est le rendu final. `/design-premium` (skill par défaut, avant `/design-v1`) :

1. **Recherche terrain obligatoire** : 8 à 12 apps réelles et actuelles, leurs vraies captures (App Store, sites), regardées une à une. Rien de mémoire.
2. **Extraction mesurée** par référence : navigation et densité, typo (tailles, ratios, graisses), part neutres / accent / surfaces, comment l'écran reste beau sans photo, écran phare et moment signature. Puis une synthèse croisée.
3. **Pack** dans `design/pack/` : `benchmark.md`, `choregraphie.md`, `primitives.html` (3 à 5 composants étalons), `interdits.md` (6 à 8 règles JAMAIS / TOUJOURS), et `design/tokens.json` verrouillé (`getdesign lint` le fait respecter).
4. **Visual QA** : `getdesign qa <fichier>` rend l'écran dans un vrai Chrome, joue le parcours, capture chaque état dans `design/work/qa/<nom>/passe-NN/` et mesure ce qui trahit un rendu IA :
   collisions (texte ou filigrane sur un texte ou un contrôle), placeholders à initiale ou tuiles dégradées, noms qui cassent sur 3 lignes, trop de rayons, point focal absent ou typographie timide, cartes imbriquées, espacements hors grille de 4 px, texte visible sous un flottant sans voile, rond plein qui écrase une pilule compacte, fondu qui laisse passer du texte au ras des contrôles. Ces mesures tournent aussi dans `getdesign check`.
   Chaque passe suivante dit ce qui a été vu et corrigé (`--note`) ; `getdesign qa valider` refuse sous 2 passes, avec une erreur, ou si le fichier a changé depuis la dernière capture.
5. **Itérer avec focus** : `getdesign focus <fichier> "<élément>" [--selector …] [--clic …]` avant chaque itération : patterns de l'élément chez les meilleures apps (quoi regarder, bibliothèques de composants), captures déjà dans le projet et la banque, composition mesurée sur le rendu (rangée sans hiérarchie, zone morte, texte fantôme, rythme, alignements, cibles) et fiche `design/work/focus/<nom>/fiche-NN.md` à remplir (3 captures vues, pattern retenu, 3 à 5 améliorations dont une appliquée). `iterate --file` et `qa valider` refusent un focus incomplet.

## Noyau et archétypes : la méthode fixe, l'esthétique interchangeable

getdesign sépare deux couches, pour éviter à la fois le « clone de Linear » et le slop générique :

| Couche | Rôle | Contenu |
|---|---|---|
| **Noyau** (`template/core/noyau.md`) | Le même pour tout projet | Primitifs codés avant les écrans, vrai contenu + 3 cas limites (`data-cas="titre-long"`, `"vide"`, `"erreur"`), critères mécaniques, 1 moment signature au plus par flux, passe de finition prouvée |
| **Archétype** (`template/archetypes/<id>/`) | Interchangeable, **aucun par défaut** | Tokens de structure (rayons, ombres, courbes, durées), traitement de l'image, grammaire de motion, interdits propres vérifiés par `getdesign lint`, primitifs codés compacts (en-tête, liste, formulaire, bouton, vide, erreur) |

Deux archétypes pilotes, volontairement opposés : **`atelier-dense`** (outil quotidien : dégradés, ombres lourdes, rayons > 8 px, boucles et délais sur les actions interdits) et **`immersif-media`** (média, image, mouvement : interdits l'easing générique sur les transitions principales, le texte brut sur image, le halo en couleur littérale déconnecté du média, l'animation qui retarde une action). Les 8 familles de design restent des lectures possibles ; les autres archétypes viendront après test en conditions réelles.

- `getdesign archetype use <id>` copie **seulement** ce pack dans `design/archetype/` et reporte ses tokens de structure (couleurs et polices intactes ; `archetype off` remet tout). `getdesign pack` montre le payload servi (noyau + pack actif + signatures), sous un budget de 10 Ko.
- **Moment signature** : `getdesign signature add --flux … --declencheur … --mecanique … --physique … --reduced …`. Refusé si un champ manque, si la physique est un adjectif ou `ease`, ou si le flux a déjà le sien. Dans le rendu, `data-signature` et `data-signature-trigger` : `getdesign check` clique le déclencheur en `prefers-reduced-motion: reduce` et signale tout déplacement (CSS, View Transitions ou ressort en JS).
- **Passe de finition** : `getdesign finition start <fichier>` → retirer → `getdesign finition coupe --type conteneur|bordure|ombre|texte|decor|animation --quoi "…"` → `getdesign finition valider`. Refusée si le fichier n'a pas changé, si moins de 3 coupes se lisent dans le code (les mesures avant/après doivent baisser d'autant), si un cas limite manque, si un interdit de l'archétype reste, ou si `check` voit un débordement, un état muet ou une signature qui bouge en reduced-motion.

## Plusieurs apps, un espace chacune

Le Studio gère plusieurs projets. Chaque app garde **tout** dans son propre dossier `design/` : moodboard, tokens, versions et comparaisons, goût appris, direction, composants, banc d'essai. Rien ne passe d'un projet à l'autre, sauf la bibliothèque de références par famille (`~/.getdesign/library`), partagée exprès.

- Le registre `~/.getdesign/projects.json` ne contient que les chemins et les noms. Un `design/` existant n'est ni copié ni modifié : il est enregistré la première fois que tu lances `getdesign studio` depuis l'app (ou `getdesign init`).
- En haut de la barre latérale : le nom de l'app et son dossier. Clique dessus pour changer de projet, en ajouter un (navigation dans tes dossiers, installation de getdesign si l'app n'a pas encore `design/`), le renommer ou le retirer du Studio.
- Chaque onglet du navigateur a son projet dans l'URL (`?p=quranpwa`) : deux onglets peuvent montrer deux apps en même temps, chacun avec son propre rafraîchissement live.
- Les clés API sont lues dans le `.env` de chaque app (le shell reste prioritaire) : celles d'une app ne servent jamais à une autre.

## Importer des références

```bash
getdesign import https://dribbble.com/shots/123 https://linear.app   # liens
getdesign import capture.png --url https://pinterest.com/pin/42/     # capture + lien source
```

Ou l'onglet **Importer** du Studio (plusieurs liens d'un coup, suivi de chaque import).

- **Galeries** (Dribbble, Behance, Mobbin, Godly, Awwwards, Land-book, Savee…) : on récupère l'image de partage du post (`og:image`).
- **N'importe quel site** : capture d'écran 1440×900 de la page avec ton Chrome, Edge ou Chromium en mode headless (rien à installer). Sans navigateur, on prend l'image de partage. `--capture` / `--no-capture` pour forcer.
- **Pinterest, Instagram, X** : API fermées, donc import manuel. Fais une capture et donne le lien comme source (dans le Studio : colle le lien, puis la capture).
- **Couleurs dominantes** : calculées sur l'image (PNG et SVG directement ; JPEG et WebP via `sips` sur macOS ou ImageMagick, sinon par le Studio à l'ouverture). Elles sont envoyées aux modèles avec le reste du moodboard.
- Un lien déjà présent n'est pas réimporté (`--force` pour le refaire). Si un site bloque les robots, le message propose de passer par une capture.

## Le flux de travail

1. **Vision** : dans Claude Code, `/design-brief`. Colle ton cahier des charges s'il existe. Claude remplit `brief.md`, `vision.md`, `parcours.md`.
2. **Besoins** : `/design-ux`. Les jobs, les contextes d'usage réels (en conduite, une main, la nuit…), le chemin le plus court vers le job n° 1, la hiérarchie des écrans, les flux testables. Chaque rendu sera joué contre eux.
3. **Concept** : `/design-concept`. L'idée en une phrase, le territoire, le moment signature, la version à battre, les qualités à chercher.
4. **Recherche** : `/design-research`, en autonomie. Claude cherche d'abord dans la banque, puis sur le web à partir des qualités du concept (hors catégorie surtout), scrape les candidats, regarde les captures, rejette ce qui n'est pas au-dessus du lot, extrait des éléments mesurés, les range dans la banque et les apporte au moodboard, puis écrit la synthèse par écran. Tes propres captures (Pinterest, Insta, X) passent par le Studio puis `/design-moodboard`.
5. **v1** : `/design-craft` (par défaut : une direction poussée par Claude Code, sans coût d'API) ou `/design-compare` (ou l'onglet Versions, avec le champ « Écran du parcours ») sur l'écran clé, avec une demande qui décrit l'écran et son contenu, pas le design. Trois directions différentes, rendues et capturées, une critique. Le coût estimé s'affiche avant de lancer. Tu gardes, rejettes, commentes, puis tu fusionnes ce que tu as choisi.
6. **v2, v3, v4…** : `/design-iterate` ou le champ « Ton retour » du Studio, jusqu'à la version finale.
7. **Direction** : « Choisir » puis « En faire la direction du projet » (ou `getdesign adopt … --direction`) reporte la palette, la typo et les polices dans `tokens.json` ; `getdesign components` extrait les composants. `/design-direction` complète (thème sombre, règles). La vue Projet montre où tu en es.
8. **Développer** : quand tu codes une feature, Claude applique `design-apply` (tokens uniquement, tous les états, réutilisation des composants) puis s'auto-relit avec `design-review`.
9. **Au fil de l'eau** : tes préférences durables vont dans `rules.md`. Le Studio reflète tout en direct.

## Pourquoi les propositions ne se ressemblent plus

Sur un premier vrai projet, les trois modèles de l'époque (Claude, GPT, Gemini) rendaient presque le même écran. Les causes, et ce qui a changé :

| Cause | Maintenant |
|---|---|
| La demande imposait déjà hex, polices, rayons et structure | Le Studio et le skill demandent de décrire l'écran et son contenu ; la CLI prévient si la demande impose des couleurs |
| Le prompt système citait des marques à imiter et exigeait un respect « strict » | Le contexte est une matière à interpréter ; les règles sont des garde-fous |
| Tokens jamais choisis, mais imposés | Tokens par défaut détectés : chaque proposition définit sa palette |
| Moodboard surtout fait de pages d'accueil, résumé en une palette | Écrans d'apps comparables, patterns par référence, envoyés bruts et groupés par écran ; la synthèse n'est « qu'une lecture » |
| Les images « à éviter » étaient envoyées comme références | Jamais envoyées ; les images de l'écran demandé passent en premier, légendées |
| Images externes interdites : initiales et visages en SVG | Vraies images de contenu dans `design/assets/` |
| La fusion faisait la moyenne des trois | Lectures qui s'excluent, critique sans fusion, fusion seulement de tes choix |

## Qualité sans enfermement

L'outil apprend de tes choix et mesure sa qualité, sans te ramener vers un seul style :

| Risque | Garde-fou |
|---|---|
| Un goût unique appliqué partout | Familles de design explicites ; le goût est rangé par famille et propre au projet (il ne suit pas d'un projet à l'autre) |
| Boucle de renforcement (on ne te montre que ce que tu as déjà aimé) | La dernière lecture de chaque comparaison est une piste d'exploration : elle ne reçoit pas le goût et doit choisir une famille que le projet ne favorise pas |
| Règles qui uniformisent | Les règles d'une famille ne s'appliquent qu'aux propositions de cette famille, après le choix de la lecture |
| Juge qui lisse les différences | La critique visuelle juge chaque proposition seule, contre sa propre lecture ; une proposition audacieuse ou clivante n'est pas un défaut |
| Croire que l'outil aide sans le vérifier | Banc d'essai à l'aveugle contre un prompt à froid, score cumulé dans `design/bench/score.json` |

Réglages (`design.config.json`) : `"generation": { "critic": "retry" | "flag" | "off", "criticThreshold": 6 }`, `"taste": { "explore": false }` pour couper la piste d'exploration.

## Utiliser les tokens dans l'app

```css
/* CSS classique */
@import "../design/build/tokens.css";
.card { background: var(--color-surface); border-radius: var(--radius-lg); }
```

```css
/* Tailwind v4 : génère bg-surface, text-muted, font-display, rounded-lg… */
@import "tailwindcss";
@import "../design/build/tailwind.css";
```

Thème sombre : `<html data-theme="dark">` (surcharges dans `tokens.json` → `$themes.dark`).

## Structure

```
bin/getdesign.js         CLI
lib/                     init, serveur du Studio, tokens, appels modèles, comparaison, critique (critic.js),
                         familles et bibliothèque (library.js), goût (taste.js), banc d'essai (bench.js),
                         import de références (importer.js, png.js, palette.js), couche UX (ux.js : jobs,
                         contextes, flux joués)
test/                    npm test (fausses API locales, aucun appel réel)
studio/                  interface du Studio (HTML/CSS/JS vanilla)
template/design/         ce que `init` copie dans l'app
template/skills/         les skills Claude Code
template/library/        les familles de design livrées
```

## Limites connues (MVP)

- Pinterest, Instagram et X n'ont pas d'API ouverte : import par capture ou lien.
- Les appels aux trois API sont testés contre de fausses API locales qui reproduisent leurs formats ; lance `getdesign doctor` puis une première comparaison pour valider avec tes vraies clés. La qualité des lectures divergentes ne se mesure qu'avec de vrais modèles.
- La recherche de références dépend des outils web de Claude Code ; Mobbin et certaines galeries demandent un compte : fais une capture si besoin.
- Une comparaison divergente fait 7 à 9 appels (3 lectures, jusqu'à 2 relances, 3 rendus, 1 critique) au lieu de 4 : un peu plus long et plus cher. `--no-diverge` revient à l'ancien mode.
- Les sites derrière connexion (Mobbin pour certains écrans, par exemple) ne donnent que leur image publique : fais une capture si besoin.
- La critique visuelle ajoute un appel par proposition (et un rendu de plus si elle est jugée banale). `--no-critic` ou `generation.critic: "flag"` pour l'alléger.
- Le banc d'essai ne vaut que par le nombre de votes : quelques paires ne prouvent rien, regarde le score après une dizaine.
- Les versions générées sont des maquettes HTML ; c'est `design-apply` qui les traduit dans la stack de l'app.
- Les propositions sont capturées avec le Chrome, Edge ou Chromium installé ; pas encore de capture des écrans de l'app elle-même pour la revue.
