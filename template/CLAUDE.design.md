<!-- getdesign -->
## Design

Le design de ce projet vit dans `design/` et c'est la source de vérité :
- `brief.md`, `vision.md`, `cahier-des-charges.md`, `parcours.md` : le produit, la cible, la direction artistique, les parcours.
- `moodboard/` : références (`refs.json` + `images/`, avec couleurs dominantes mesurées) et leur synthèse (`analysis.md`). Pour ajouter un lien ou une capture : `getdesign import <url|fichier>`.
- `tokens.json` : couleurs, typo, espacements, rayons, ombres. Généré vers `design/build/` (`tokens.css`, `tailwind.css`, `tokens.ts`) par `getdesign tokens`.
- `rules.md` : règles du design system et liste anti-slop. Les règles du projet priment.
- `components/*.html` : composants de référence visibles dans le Studio.
- `versions/` : propositions multi-modèles (Claude, GPT, Gemini, fusion) avec les retours de l'utilisateur dans `meta.json`.

Avant tout travail d'interface (nouvelle page, composant, feature avec de l'UI), utilise le skill `design-apply`. N'invente jamais une couleur, une police ou un espacement hors tokens.
Skills disponibles : `design-brief`, `design-moodboard`, `design-direction`, `design-apply`, `design-review`, `design-compare`.
Le Studio getdesign (`getdesign studio`, http://localhost:4321 ou le port libre suivant) se rafraîchit tout seul quand tu modifies `design/`. Il occupe son terminal : l'utilisateur le lance dans un terminal à part, ne le lance pas toi-même. Pour le moodboard, passe par `getdesign import` et `getdesign refs` plutôt que d'éditer `refs.json`.
