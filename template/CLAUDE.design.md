<!-- getdesign -->
## Design

Le design de ce projet vit dans `design/` et c'est la source de vérité :
- `brief.md`, `vision.md`, `cahier-des-charges.md`, `parcours.md` : le produit, la cible, la direction artistique, les parcours.
- `concept.md` : l'idée, le territoire, le moment signature et « la version à battre » (ce qu'un simple prompt donnerait). Rempli par `/design-concept` avant toute recherche. C'est le cap de tout le reste.
- `moodboard/` : références (`refs.json` + `images/`), chacune avec son cercle (`hors-categorie`, `produit`, `domaine`, `categorie`), son écran, et des patterns mesurés (quoi + mesures → pourquoi → comment le transposer). `getdesign research` dit si la recherche est suffisante.
- Banque de design partagée entre projets (`~/.getdesign/bank`) : sites et apps scrapés (captures, typo, couleurs, mouvement mesurés) et éléments extraits (composants, mises en page, mouvements, typos, palettes, matières, principes). Accès : serveur MCP `getdesign` (outils `bank_search`, `bank_get`, `bank_scrape`, `bank_add_item`, `bank_use`, `design_context`) ou CLI (`getdesign scrape`, `getdesign bank …`).
- `assets/` : vraies images de contenu (photos, pochettes…) à utiliser dans les maquettes (`getdesign assets add`).
- `tokens.json` : couleurs, typo, espacements, rayons, ombres. Généré vers `design/build/` (`tokens.css`, `tailwind.css`, `tokens.ts`) par `getdesign tokens`.
- `rules.md` : règles du design system et liste anti-slop. Les règles du projet priment.
- `direction.json` : la proposition qui a donné sa palette, sa typo et ses polices au projet. `getdesign project` résume la direction, les écrans et leur choix final.
- `taste.md` : goût appris sur CE projet (raisons des Garder / Rejeter). Indicatif, jamais une consigne.
- `versions/` : pour chaque écran, la direction d'atelier rendue par Claude Code (`mode: craft`) et, en option, une alternative Gemini, puis les itérations `v2.html`, `v3.html`… sur celle qui est choisie (`meta.json` → `iterations`, avec chaque retour).
- `components/*.html` : composants de référence visibles dans le Studio.

**Le plus court : `/design-v1`** fait tout d'un coup (contexte → concept court → recherche avec la barre de niveau produit, c'est-à-dire les écrans des meilleures apps publiées via `getdesign apps` → prototype complet cliquable avec du vrai contenu → critique Gemini → finition → Studio). C'est la voie par défaut quand l'utilisateur veut une app ou un proto : ne lui demande pas de captures.
Le chemin détaillé : `/design-brief` → `/design-concept` → `/design-research` (autonome : cherche, scrape, extrait, range dans la banque) → `/design-craft` (v1 par défaut : tu rends UNE direction toi-même, sans coût d'API, en plusieurs passes de finition face aux références de niveau ; Gemini sert de critique externe face aux références ; `/design-compare` lui fait explorer une direction alternative, en option) → `/design-iterate` (v2, v3… sur les retours de l'utilisateur) → `design-apply` dans le code.
Avant tout travail d'interface (nouvelle page, composant, feature avec de l'UI), utilise le skill `design-apply`. N'invente jamais une couleur, une police ou un espacement hors tokens.
Skills : `design-v1`, `design-brief`, `design-concept`, `design-research`, `design-moodboard`, `design-direction`, `design-craft`, `design-compare`, `design-iterate`, `design-library`, `design-apply`, `design-review`, `design-refonte` (repenser le produit entier : architecture, navigation, parcours, 4 écrans et un prototype cliquable, quand l'utilisateur veut « tenter autre chose » au-delà des couleurs), et `design-savoir-faire` (le métier : typo, couleur, mise en page, mouvement, images, mobile, finitions, CSS moderne, niveau produit, anti-slop ; un fichier par sujet, lu au besoin ; plus une bibliothèque de skills publics dans `externes/`, installée par `getdesign skills add all`).
Outils MCP pour le rendu : `fonts_search`, `icons_search`, `images_search`, `color_check` (serveur `getdesign`), et selon `.mcp.json` `playwright`, `chrome-devtools`, `context7` (catalogue : `getdesign mcp list`). Préfère une vraie fonte, une vraie icône et un contraste mesuré à une valeur inventée.
Pour une comparaison, décris l'écran et son contenu, jamais les couleurs ou les polices dans la demande : sinon les trois directions rendent la même chose.
On s'inspire des principes, des mesures et des techniques des références ; on ne copie jamais leur code, leurs textes ni leurs visuels.
Le Studio getdesign (`getdesign studio`, http://localhost:4321) se rafraîchit tout seul quand tu modifies `design/`. Il occupe son terminal : l'utilisateur le lance dans un terminal à part, ne le lance pas toi-même. Pour le moodboard, passe par `getdesign import`, `getdesign bank use` et `getdesign refs` plutôt que d'éditer `refs.json`.
Lance toujours la commande `getdesign` directement, jamais `npx getdesign` : sur npm, ce nom appartient à un autre outil.
<!-- /getdesign -->
