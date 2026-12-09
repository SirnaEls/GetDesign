---
name: design-direction
description: Transforme le brief et le moodboard en direction artistique et en tokens (couleurs, typo, espacements, rayons, ombres) dans design/tokens.json. À utiliser pour créer ou faire évoluer la DA, la palette, la typographie ou le logo.
---

# Direction artistique et tokens

## Étapes
1. Lis `concept.md` (sinon propose `/design-concept`), `brief.md`, `vision.md`, `moodboard/analysis.md`, `refs.json` (avec les patterns) et `rules.md`. Si `getdesign research` signale des problèmes, propose d'abord `/design-research` : une direction tirée d'un moodboard mince sera générique.
2. **Le plus efficace : laisser les modèles proposer les directions.** Lance `/design-compare` sur l'écran le plus important, avec une demande qui décrit l'écran et son contenu, sans couleurs ni polices. Tant que `tokens.json` est celui par défaut, chaque modèle propose sa propre palette et sa typo dans sa lecture (`meta.json` → `readings`). L'utilisateur garde, rejette, fusionne.
3. Si l'utilisateur préfère lire d'abord : propose **2 ou 3 directions distinctes** (pas des variations), chacune en 5 lignes : nom, parti pris, **structure** (layout de l'écran clé, densité, composant signature), palette (5 à 7 couleurs hex avec rôle), typo, forme (rayons, ombres). Rattache chaque direction à 1 ou 2 références nommées dont elle reprend les patterns.
   - Deux directions qui ne diffèrent que par la palette ou la police sont **une seule** direction : fais varier d'abord la structure, ensuite les couleurs.
   - Ne lance pas une comparaison par direction en imposant ses hex et ses polices dans la demande : les trois directions exécuteraient la même consigne et rendraient la même chose. Mets la direction dans `tokens.json` d'abord (même provisoirement), puis compare des écrans.
4. **Le plus direct** : quand l'utilisateur a choisi une proposition, `getdesign adopt <version> <fichier> --direction` (ou le bouton « En faire la direction du projet » du Studio) reporte ses variables `:root` et ses polices Google dans `tokens.json` et `design.config.json`, écrit `direction.json` et régénère `design/build/`. Les tokens d'avant restent dans la version (`getdesign direction revert`). Puis `getdesign components` extrait ses composants dans `design/components/`. Complète ensuite à la main ce que le HTML ne portait pas (thème sombre, états).
5. Sinon, quand une direction est choisie (souvent la lecture d'une proposition adoptée : reprends sa `palette` et sa `typographie` depuis `meta.json` → `readings`) :
   - Mets à jour `design/tokens.json` (garde les noms de tokens existants, l'app en dépend ; ajoute plutôt que renommer). Ajoute le thème sombre sous `$themes.dark` si pertinent.
   - Mets à jour `design.config.json` → `fonts` (familles Google Fonts et graisses).
   - Écris la direction dans `vision.md` → "Direction retenue".
   - Ajoute les règles propres au projet dans `rules.md` → "Règles du projet".
   - Lance `getdesign tokens` (ou laisse le Studio le faire) pour régénérer `design/build/`.
6. Vérifie les contrastes : texte `fg` et `muted` sur `bg` et `surface`, `accent-fg` sur `accent` (AA : 4.5:1). Le Studio les affiche dans l'onglet Couleurs.
7. Logo : si demandé, produis des propositions SVG simples dans `design/brand/` (`logo.svg`, `logo-mark.svg`), uniquement avec les couleurs des tokens.

## Règles
- Une palette retenue a des rôles, pas juste des couleurs : fond, surface, texte, texte secondaire, bordure, accent, états.
- Pas plus de 2 familles de polices (+ une mono si l'app affiche des données).
- Évite les choix par défaut : chaque token doit pouvoir être justifié par la vision ou une référence.
