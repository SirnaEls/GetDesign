<!-- getdesign -->
## Design

Le design de ce projet vit dans `design/` et c'est la source de vérité :
- `brief.md`, `vision.md`, `cahier-des-charges.md`, `parcours.md` : le produit, la cible, la direction artistique, les parcours.
- `moodboard/` : références (`refs.json` + `images/`) : des écrans d'apps comparables, chacun avec son écran du parcours, son app d'origine et des patterns précis, plus leur synthèse par écran (`analysis.md`). Pour ajouter un lien ou une capture : `getdesign import <url|fichier> --kind screen --screen … --product …`. `getdesign research` dit si la recherche est suffisante.
- `assets/` : vraies images de contenu (photos, pochettes…) à utiliser dans les maquettes (`getdesign assets add`).
- `tokens.json` : couleurs, typo, espacements, rayons, ombres. Généré vers `design/build/` (`tokens.css`, `tailwind.css`, `tokens.ts`) par `getdesign tokens`.
- `rules.md` : règles du design system et liste anti-slop. Les règles du projet priment.
- `direction.json` : la proposition qui a donné sa palette, sa typo et ses polices au projet (`getdesign adopt … --direction`, `getdesign direction revert`). `getdesign project` résume la direction, les écrans et leur choix final, et ce qu'il reste à décider.
- `taste.md` : goût appris sur CE projet (raisons des Garder / Rejeter, par famille de design). Indicatif, jamais une consigne : ne t'en sers pas pour ramener tout le projet vers un seul style.
- `bench/` : bancs d'essai à l'aveugle (getdesign contre prompt à froid) et score cumulé.
- Bibliothèque partagée entre projets (`~/.getdesign/library`, `getdesign library`) : familles de design (règles par type : minimal, éditorial, brutaliste…) et références validées.
- `components/*.html` : composants de référence visibles dans le Studio.
- `versions/` : propositions multi-modèles. Chaque modèle écrit sa lecture du contexte puis la rend (`readings.md`, `<modèle>.html` et `.png`), le juge critique (`judge.md`), l'utilisateur garde ou rejette (`meta.json` → `feedback`), puis `getdesign fuse` combine ce qu'il a choisi.

Avant tout travail d'interface (nouvelle page, composant, feature avec de l'UI), utilise le skill `design-apply`. N'invente jamais une couleur, une police ou un espacement hors tokens.
Skills disponibles : `design-brief`, `design-research`, `design-moodboard`, `design-direction`, `design-compare`, `design-library`, `design-apply`, `design-review`.
Pour une comparaison, décris l'écran et son contenu, jamais les couleurs ou les polices dans la demande : sinon les trois directions rendent la même chose.
Le Studio getdesign (`getdesign studio`, http://localhost:4321 ou le port libre suivant) se rafraîchit tout seul quand tu modifies `design/`. Il occupe son terminal : l'utilisateur le lance dans un terminal à part, ne le lance pas toi-même. Pour le moodboard, passe par `getdesign import` et `getdesign refs` plutôt que d'éditer `refs.json`.
Lance toujours la commande `getdesign` directement, jamais `npx getdesign` : sur npm, ce nom appartient à un autre outil.
