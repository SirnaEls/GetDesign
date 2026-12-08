---
name: design-compare
description: Fait produire la même proposition d'écran ou de composant par Claude, GPT et Gemini, puis fusionne le meilleur des trois avec un modèle juge. À utiliser pour explorer une direction, un écran clé ou un composant quand l'utilisateur veut plusieurs options ou "le meilleur des trois modèles".
---

# Comparaison multi-modèles

## Lancer
1. Formule une demande précise et autonome : écran ou composant, parcours concerné, contenu réel attendu, contraintes (desktop/mobile, état), et les références du moodboard à suivre (par leur titre). Décris le contenu et l'intention plutôt qu'un layout figé : si tu dictes tout le layout, les trois modèles rendent le même écran. Exemple : "Écran d'accueil du tableau de bord pour un freelance qui ouvre l'app le lundi matin : ses 3 factures en retard, son CA du mois, une action principale 'Relancer'. Desktop 1440px."
2. Lance depuis la racine du projet :
   ```bash
   getdesign compare "<demande>"            # Claude + GPT + Gemini + fusion
   getdesign compare "<demande>" --only claude,gemini
   getdesign compare "<demande>" --label "Direction B noir neutre"   # nom du dossier
   ```
   Une comparaison prend plusieurs minutes : lance-la en arrière-plan et attends sa fin. Pour comparer plusieurs directions, lance-les **l'une après l'autre** avec un `--label` par direction (les quotas API, Gemini surtout, sautent vite en parallèle). Les seules options sont `--only`, `--no-judge`, `--no-images` et `--label` : une option inconnue est refusée.
   (ou bouton "Comparer" dans l'onglet Versions du Studio). Avant la première comparaison, lance `getdesign doctor` : il vérifie chaque clé et chaque modèle sans rien générer. Les clés viennent de `.env` : `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`. Le contexte envoyé = brief, vision, cahier des charges, parcours, règles, moodboard (notes + jusqu'à 6 images) et tokens.
3. Les résultats arrivent dans `design/versions/<date>-<label ou début de la demande>/` (suffixe `-2`, `-3` si le nom existe déjà) : `claude.html`, `gpt.html`, `gemini.html`, `fusion.html`, `judge.md` (analyse et notes du juge), `meta.json`. Le Studio les affiche côte à côte.

## Itérer
1. Lis `judge.md` et le `feedback` de l'utilisateur dans `meta.json` (notes, commentaires, version `adopted`).
2. Résume en 3 lignes ce qui ressort, puis propose : relancer avec une demande affinée, ou retoucher toi-même la version retenue (crée `v2.html` dans le même dossier, le Studio l'affiche).
3. Quand une version est adoptée :
   - Reporte les décisions durables dans `rules.md`, `vision.md` ou `tokens.json`.
   - Implémente-la dans l'app avec `design-apply` (en traduisant le HTML vers les composants et la stack du projet, pas en copiant-collant).

## En cas d'erreur
Les messages disent quoi faire. Les plus fréquents :
- **clé absente ou refusée** : la clé manque dans `.env` ou est invalide ; un modèle sans clé est simplement ignoré.
- **modèle inconnu** : change `models` dans `design/design.config.json` (le message donne des noms valides), puis `getdesign doctor`.
- **quota épuisé** : crédit à recharger chez le fournisseur ; la comparaison continue avec les autres, et si c'est le juge, un autre modèle fait la fusion. `getdesign doctor --live` vérifie le crédit de chaque modèle avant une série de comparaisons.
- **statut `interrupted`** : le processus a été arrêté (Ctrl+C, kill) ; relance la comparaison.
- **réponse coupée** : augmente `generation.maxTokens` ou découpe la demande.
