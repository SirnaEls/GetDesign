# getdesign

Un design system de qualité qui vit **dans le repo** de ton app, que l'IA comprend et respecte pendant que tu continues à coder les features.

- **`design/`** : brief, vision, cahier des charges, parcours, moodboard, tokens, règles anti-slop, composants, versions.
- **8 skills Claude Code** que Claude charge selon le besoin.
- **Un Studio local** (`getdesign studio`) (`localhost:4321`, sans backend externe) qui se rafraîchit en live quand Claude modifie `design/`.
- **Recherche de références en plusieurs passes** : des écrans d'apps comparables (pas des pages d'accueil), écran par écran du parcours, avec des patterns précis et transposables, du mouvement, de la typo et de vraies images de contenu. `getdesign research` refuse un moodboard trop mince.
- **Comparaison multi-modèles divergente** : Claude, GPT et Gemini lisent le même contexte et chacun propose une lecture différente (structure, palette, typo), rendue en HTML et capturée. Le juge critique sans fusionner ; tu gardes ou rejettes, puis `getdesign fuse` combine seulement ce que tu as choisi.
- **Plusieurs familles de design, pas un style unique** : minimal, éditorial, brutaliste, chaleureux, premium sombre, ludique, dense et technique, organique (et les tiennes). Chaque lecture choisit sa famille ; les règles de la famille servent de garde-fous au rendu.
- **Goût appris, sans enfermement** : chaque Garder / Rejeter, avec une phrase de raison, nourrit `design/taste.md` (propre au projet, rangé par famille). Une des trois lectures l'ignore toujours pour explorer une autre famille.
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

`init` crée `design/`, copie les skills dans `.claude/skills/`, ajoute une section Design à `CLAUDE.md`, `.env` au `.gitignore`, et un script `npm run design`. Rien d'existant n'est écrasé dans `design/`.

Pour avoir la commande partout : `cd getdesign && npm link`, puis `getdesign …` dans n'importe quel projet.

## Clés API (pour la comparaison multi-modèles)

Dans le `.env` de l'app :

```
ANTHROPIC_API_KEY=...
OPENAI_API_KEY=...
GEMINI_API_KEY=...
```

Une ou deux clés suffisent : les modèles sans clé sont ignorés. Vérifie tes clés et tes modèles avec `getdesign doctor` (aucun token consommé).

Réglages dans `design/design.config.json` :

```json
"models": { "claude": "claude-opus-5-5", "gpt": "gpt-6.2-astra", "gemini": "gemini-4-neon", "judge": "claude" },
"generation": { "effort": "high", "maxTokens": { "claude": 64000, "gpt": 64000, "gemini": 65536 }, "timeoutMinutes": 15 }
```

- Les trois API sont appelées en streaming (Messages API d'Anthropic, Responses API d'OpenAI, `streamGenerateContent` de Gemini) : pas de coupure sur les longues générations.
- `effort` règle la profondeur de réflexion de Claude et GPT (`low`, `medium`, `high`…). Gemini 4 réfléchit en `high` par défaut.
- Les erreurs disent quoi faire : clé absente ou refusée, modèle inconnu (avec des noms valides), quota épuisé, limite de débit, surcharge, réponse coupée. Surcharge et limite de débit sont réessayées automatiquement.
- Avec Claude Opus 5.5, le repli automatique côté serveur est activé (`fallbacks: "default"`) : si le modèle refuse une demande, un autre modèle Claude prend le relais.

## Commandes

| Commande | Rôle |
|---|---|
| `getdesign init [dossier]` | Installe le framework dans une app |
| `getdesign studio [--port 4321]` | Lance le Studio (ouvre le navigateur). Un seul Studio pour toutes tes apps : lancé depuis le dossier d'une app, il l'enregistre et l'ouvre ; si un Studio tourne déjà, il lui confie ce projet au lieu d'en lancer un 2e. Si le port est pris par autre chose, prend le port libre suivant. À lancer dans un terminal à part (il l'occupe tant qu'il tourne) |
| `getdesign projects` | Liste les projets du Studio. `projects add <dossier> [--name …] [--init]`, `projects rename <id> "Nom"`, `projects remove <id>` (ne supprime aucun fichier) |
| `--project <id>` | Avec n'importe quelle commande (`compare`, `tokens`, `research`…) : vise ce projet depuis n'importe quel dossier |
| `getdesign tokens` | Régénère `design/build/` depuis `tokens.json` |
| `getdesign compare "<demande>"` | Lectures divergentes, rendus, captures, critique (`--only claude,gemini`, `--label`, `--no-judge`, `--no-images`, `--no-diverge`, `--no-capture`) |
| `getdesign fuse [version] --keep "structure:gemini,palette:claude"` | Combine ce que tu as choisi (sans `--keep` : les propositions « Garder » du Studio) |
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
2. **Recherche** : `/design-research`. Claude fait un plan (concurrents bien faits, apps d'un usage voisin, la question de design de chaque écran), collecte des écrans réels (Mobbin, Screensdesign, Page Flows, App Store, Dribbble), extrait des patterns mesurés, ajoute de vraies images de contenu, et boucle jusqu'à ce que `getdesign research` passe. Tes propres captures (Pinterest, Insta, X) passent par le Studio puis `/design-moodboard`.
3. **Explorer** : `/design-compare` (ou l'onglet Versions, avec le champ « Écran du parcours ») sur l'écran clé, avec une demande qui décrit l'écran et son contenu, pas le design. Trois lectures différentes, rendues et capturées, une critique. Tu gardes, rejettes, commentes, puis tu fusionnes ce que tu as choisi.
4. **Direction** : « Choisir » puis « En faire la direction du projet » (ou `getdesign adopt … --direction`) reporte la palette, la typo et les polices dans `tokens.json` ; `getdesign components` extrait les composants. `/design-direction` complète (thème sombre, règles). La vue Projet montre où tu en es.
5. **Développer** : quand tu codes une feature, Claude applique `design-apply` (tokens uniquement, tous les états, réutilisation des composants) puis s'auto-relit avec `design-review`.
6. **Itérer** : tes préférences durables vont dans `rules.md`. Le Studio reflète tout en direct.

## Pourquoi les trois modèles ne rendent plus la même chose

Sur un premier vrai projet, les trois modèles rendaient presque le même écran. Les causes, et ce qui a changé :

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
                         import de références (importer.js, png.js, palette.js)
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
