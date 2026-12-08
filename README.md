# getdesign

Un design system de qualité qui vit **dans le repo** de ton app, que l'IA comprend et respecte pendant que tu continues à coder les features.

- **`design/`** : brief, vision, cahier des charges, parcours, moodboard, tokens, règles anti-slop, composants, versions.
- **6 skills Claude Code** que Claude charge selon le besoin.
- **Un Studio local** (`getdesign studio`) (`localhost:4321`, sans backend externe) qui se rafraîchit en live quand Claude modifie `design/`.
- **Comparaison multi-modèles** : la même demande à Claude, GPT et Gemini, puis un juge fusionne le meilleur des trois.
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

Une ou deux clés suffisent : les modèles sans clé sont ignorés. Les modèles se changent dans `design/design.config.json` → `models` (par défaut `claude-opus-5-5`, `gpt-6.2-astra`, `gemini-3.1-pro-preview`, juge `claude`).

## Commandes

| Commande | Rôle |
|---|---|
| `getdesign init [dossier]` | Installe le framework dans une app |
| `getdesign studio [--port 4321]` | Lance le Studio (ouvre le navigateur) |
| `getdesign tokens` | Régénère `design/build/` depuis `tokens.json` |
| `getdesign compare "<demande>"` | Claude + GPT + Gemini puis fusion (`--only claude,gemini`, `--no-judge`, `--no-images`) |

## Le flux de travail

1. **Vision** : dans Claude Code, `/design-brief`. Colle ton cahier des charges s'il existe. Claude remplit `brief.md`, `vision.md`, `parcours.md`.
2. **Moodboard** : glisse tes captures (Pinterest, Insta, X…) ou des liens dans l'onglet Moodboard du Studio, puis `/design-moodboard`. Claude regarde chaque image, note ce qu'on garde et ce qu'on évite, et écrit la synthèse. S'il a un navigateur, il cherche aussi sur Godly, Mobbin, Dribbble, Behance, Awwwards.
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
lib/                     init, serveur du Studio, tokens, appels modèles, comparaison
studio/                  interface du Studio (HTML/CSS/JS vanilla)
template/design/         ce que `init` copie dans l'app
template/skills/         les skills Claude Code
```

## Limites connues (MVP)

- Pinterest, Instagram et X n'ont pas d'API ouverte : import par capture ou lien.
- Les versions générées sont des maquettes HTML ; c'est `design-apply` qui les traduit dans la stack de l'app.
- Pas encore de capture automatique d'écrans de l'app pour la revue (prévu : Playwright).
