# getdesign

Un design system de qualité qui vit **dans le repo** de ton app, que l'IA comprend et respecte pendant que tu continues à coder les features.

- **`design/`** : brief, vision, cahier des charges, parcours, moodboard, tokens, règles anti-slop, composants, versions.
- **6 skills Claude Code** que Claude charge selon le besoin.
- **Un Studio local** (`getdesign studio`) (`localhost:4321`, sans backend externe) qui se rafraîchit en live quand Claude modifie `design/`.
- **Comparaison multi-modèles** : la même demande à Claude, GPT et Gemini, puis un juge fusionne le meilleur des trois.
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
| `getdesign studio [--port 4321]` | Lance le Studio (ouvre le navigateur). Si le port est pris : réutilise le Studio déjà lancé pour ce dossier, sinon prend le port libre suivant. À lancer dans un terminal à part (il l'occupe tant qu'il tourne) |
| `getdesign tokens` | Régénère `design/build/` depuis `tokens.json` |
| `getdesign compare "<demande>"` | Claude + GPT + Gemini puis fusion (`--only claude,gemini`, `--no-judge`, `--no-images`) |
| `getdesign doctor [--live]` | Vérifie les clés et les modèles configurés, sans rien générer. `--live` envoie une demande minuscule à chaque modèle pour détecter un quota ou un crédit épuisé |
| `getdesign refs` / `refs set <id> --keep … --avoid …` / `refs remove <id>` | Liste, annote ou retire des références du moodboard sans toucher `refs.json` à la main |
| `getdesign import <url\|fichier>…` | Ajoute des références au moodboard : image, titre, couleurs (`--capture`, `--no-capture`, `--url`, `--note`, `--tags`, `--force`) |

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
2. **Moodboard** : importe des liens (`getdesign import` ou onglet Importer) et glisse tes captures (Pinterest, Insta, X…) dans le Studio, puis `/design-moodboard`. Claude regarde chaque image, note ce qu'on garde et ce qu'on évite, et écrit la synthèse. S'il a un navigateur, il cherche aussi sur Godly, Mobbin, Dribbble, Behance, Awwwards.
3. **Direction** : `/design-direction` propose 2 ou 3 directions distinctes ; tu en choisis une, il écrit les tokens. Tu ajustes les couleurs directement dans le Studio.
4. **Explorer** : `/design-compare` (ou l'onglet Versions) pour un écran clé. Tu notes, commentes, cliques « Retenir ».
5. **Développer** : quand tu codes une feature, Claude applique `design-apply` (tokens uniquement, tous les états, réutilisation des composants) puis s'auto-relit avec `design-review`.
6. **Itérer** : tes préférences durables vont dans `rules.md`. Le Studio reflète tout en direct.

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
lib/                     init, serveur du Studio, tokens, appels modèles, comparaison,
                         import de références (importer.js, png.js, palette.js)
test/                    npm test (fausses API locales, aucun appel réel)
studio/                  interface du Studio (HTML/CSS/JS vanilla)
template/design/         ce que `init` copie dans l'app
template/skills/         les skills Claude Code
```

## Limites connues (MVP)

- Pinterest, Instagram et X n'ont pas d'API ouverte : import par capture ou lien.
- Les appels aux trois API sont testés contre de fausses API locales qui reproduisent leurs formats ; lance `getdesign doctor` puis une première comparaison pour valider avec tes vraies clés.
- Les sites derrière connexion (Mobbin pour certains écrans, par exemple) ne donnent que leur image publique : fais une capture si besoin.
- Les versions générées sont des maquettes HTML ; c'est `design-apply` qui les traduit dans la stack de l'app.
- Pas encore de capture automatique d'écrans de l'app pour la revue (prévu : Playwright).
