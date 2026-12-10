---
name: design-savoir-faire
description: Savoir-faire de métier pour rendre une interface au niveau d'un studio : typographie, couleur, mise en page, mouvement, images, mobile, finitions, CSS moderne, niveau produit (codes d'une app de 2026), anti-slop. Principes et mesures, jamais un style imposé. À charger par fichier, au besoin, pendant design-craft, design-iterate, design-review ou toute UI codée dans l'app.
---

# Savoir-faire design

Ce pack ne dit pas à quoi l'interface doit ressembler : la lecture, le concept et la famille choisie le disent. Il dit comment exécuter n'importe quelle direction au niveau d'un studio exigeant. Chaque fichier donne des principes, des mesures de départ et des exemples tirés de plusieurs familles (éditorial, minimal, ludique, dense-technique, organique, brutaliste, chaleureux, premium sombre). Un exemple montre une façon de faire, pas la bonne.

## Charge seulement ce dont la passe a besoin
| Fichier | Quand le lire |
|---|---|
| `typographie.md` | Choix des fontes, échelle, titres qui manquent de tenue, texte arabe ou RTL |
| `couleur.md` | Palette, contraste, mode sombre, rendu « plat » ou terne |
| `mise-en-page.md` | Grille, rythme, hiérarchie, écran qui ressemble à une pile de cartes |
| `mouvement.md` | Entrées, transitions, moment signature, courbes et durées |
| `images.md` | Photos, recadrage, traitement, absence d'images, illustrations |
| `mobile.md` | Écran 390 px, gestes, feuilles, navigation, micro-interactions |
| `finitions.md` | Dernières passes : ce qui sépare « propre » de « premium » |
| `css-moderne.md` | Techniques CSS récentes qui rendent un effet possible sans bibliothèque |
| `niveau-produit.md` | Toujours pour une app : les codes d'une app de 2026 (navigation flottante, élément persistant, transitions continues, couleur tirée du contenu, images en grand) et le test du niveau produit. Une interface propre mais « maquette » se corrige ici |
| `anti-slop.md` | Toujours avant de présenter, et pour toute critique |

Lis-les avec Read depuis ce dossier (`.claude/skills/design-savoir-faire/`). Une passe de craft en charge en général deux ou trois : celui du problème le plus visible, plus `anti-slop.md`.

## Ordre de priorité
1. Les règles du projet (`design/rules.md`) et les retours de l'utilisateur.
2. La lecture de la direction (famille, thèse, signature).
3. Ce pack. S'il contredit la lecture, la lecture gagne, et tu le dis dans ta note.

## Bibliothèque de skills publics (`externes/`)
`getdesign skills add all` y range environ 300 skills publiés par d’autres (Anthropic frontend-design, Impeccable, Emil Kowalski, GSAP, Vercel, Refactoring UI, Three.js, color-expert, Apple HIG et Material 3, lois de l’UX, critique visuelle, extraction de design system…). Ils ne se déclenchent pas seuls. Quand une passe bute sur un sujet précis (une chorégraphie, un shader, un audit d'accessibilité), lis `externes/INDEX.md`, puis le SKILL.md du skill qui couvre ce sujet. Ce sont des points de vue : la lecture de la direction passe avant, et un skill qui impose une esthétique se lit comme une option.

## Outils utiles (serveur MCP `getdesign`)
- `fonts_search` : des fontes qui existent vraiment (Google Fonts), filtrées par catégorie, écriture (arabe…), axes variables.
- `icons_search` : des icônes SVG réelles (Iconify) au lieu d'emojis ou de pictos inventés.
- `color_check` : contraste WCAG et APCA, rampe OKLCH, déclinaison sombre.
- `images_search` : photos libres de droits quand le projet n'a pas d'images.
- Si présents dans `.mcp.json` : `playwright` (ouvrir le rendu, cliquer, tester 390 px et 1440 px), `chrome-devtools` (fluidité des animations, performance), `context7` (doc à jour de Motion, GSAP, Tailwind avant d'écrire du code qui s'en sert). Catalogue : `getdesign mcp list`.
- `bank_search` : une mesure réelle (courbe, échelle, espacement) prise sur un site de la banque vaut mieux qu'une valeur inventée.

## Le geste de base
Avant de coder : écris en trois lignes ce que la direction a de singulier et où tu dépenses ton audace (un seul endroit). Après chaque rendu : regarde la capture, pas le code, et demande-toi ce qu'un directeur artistique enlèverait.
