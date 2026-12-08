---
name: design-compare
description: Fait proposer un écran ou un composant par Claude, GPT et Gemini, chacun selon sa propre lecture du même contexte (structures, palettes et typos différentes), avec rendu réel, critique comparative, puis fusion de ce que l'utilisateur a choisi. À utiliser pour explorer une direction, un écran clé ou un composant quand l'utilisateur veut plusieurs options.
---

# Comparaison multi-modèles divergente

## Avant de lancer
1. `getdesign research` doit passer. Sinon, propose `/design-research` : sur un moodboard mince, les trois modèles retombent sur la même réponse générique.
2. Rédige une demande qui décrit **l'écran et son contenu, pas le design** : à qui il sert, à quel moment, quelles données réelles, quelle action principale, quel format.
   - Bon : « Accueil pour un pratiquant qui ouvre l'app pour lancer vite une sourate : reprise de la dernière écoute (Mishary Alafasy, Al-Kahf, 12:40 sur 24:18), 8 récitateurs, navigation basse Accueil, Recherche, Favoris. Mobile 390px. »
   - Mauvais : ajouter « fond #090a0b, accent #d9b36c, Literata, rayons 8-14px, structure hero + liste ». Les trois modèles exécutent alors la même consigne et rendent la même chose. Les choix de design vont dans `tokens.json` et `rules.md`, pas dans la demande.
   - Une contrainte vraiment dure (accessibilité, contenu obligatoire, interdit culturel) a sa place dans la demande ou dans `rules.md`.

## Lancer
```bash
getdesign compare "<demande>"                     # Claude + GPT + Gemini, lectures, rendus, captures, critique
getdesign compare "<demande>" --label "Accueil"   # nom du dossier
getdesign compare "<demande>" --only claude,gemini
```
Une comparaison prend plusieurs minutes : lance-la en arrière-plan et attends sa fin. Lance-les l'une après l'autre (quotas API). Options : `--only`, `--label`, `--no-judge`, `--no-images`, `--no-diverge`, `--no-capture`. Avant la première, `getdesign doctor`.

Ce qui se passe :
1. **Lectures** : chaque modèle écrit sa lecture du contexte (ancrages dans les références, archétype de structure, palette, typo, images, mouvement, signature). Le 2e voit la 1re, le 3e les deux, et chacun doit proposer une autre lecture défendable. Une lecture trop proche d'une autre est relancée une fois. L'ordre change à chaque comparaison.
2. **Rendus** : chaque modèle rend sa propre lecture en HTML, avec les vraies images de `design/assets/`.
3. **Captures** : chaque proposition est capturée au format de la demande (`claude.png`…) si Chrome, Edge ou Chromium est installé.
4. **Critique** : le juge compare les rendus axe par axe dans `judge.md`. Il ne fusionne pas.

Tant que `tokens.json` est celui par défaut, chaque proposition définit sa palette. Une fois une direction posée, elles utilisent les tokens et signalent leurs écarts.

Résultats dans `design/versions/<date>-<label>/` : `readings.md`, `claude.html`, `gpt.html`, `gemini.html`, les `.png`, `judge.md`, `meta.json`. Le Studio les affiche côte à côte avec la lecture de chacune.

## Choisir, puis fusionner
1. L'utilisateur marque chaque proposition **Garder** ou **Rejeter** dans le Studio et commente (`meta.json` → `feedback`). S'il te le dit dans le chat, écris-le dans le Studio à sa place ou passe-le à `fuse`.
2. Résume en 3 lignes ce que disent la critique et ses retours, puis propose une combinaison concrète axe par axe.
3. Fusionne seulement ce qu'il a choisi :
   ```bash
   getdesign fuse --keep "structure:gemini,palette:claude,typo:claude,mouvement:gpt" --note "garder les portraits en grand"
   getdesign fuse              # sans --keep : les propositions « Garder », jamais les « Rejeter »
   ```
   Chaque fusion crée un nouveau fichier (`fusion.html`, `fusion-2.html`…), capturé aussi.
4. Quand une version est **adoptée** :
   - Reporte sa palette et sa typo (dans `readings`) vers `tokens.json` avec `design-direction`, et les décisions durables dans `rules.md` ou `vision.md`.
   - Implémente-la dans l'app avec `design-apply` (en traduisant le HTML vers les composants du projet, pas en copiant-collant).

## En cas d'erreur
- **clé absente ou refusée** : la clé manque dans `.env` ou est invalide ; un modèle sans clé est ignoré.
- **modèle inconnu** : change `models` dans `design/design.config.json`, puis `getdesign doctor`.
- **quota épuisé** : crédit à recharger ; la comparaison continue avec les autres, et si c'est le juge, un autre modèle fait la critique. `getdesign doctor --live` vérifie le crédit de chaque modèle avant une série de comparaisons.
- **statut `interrupted`** : le processus a été arrêté (Ctrl+C, kill) ; relance la comparaison.
- **lecture illisible** : le modèle n'a pas rendu de JSON ; relance.
- **réponse coupée** : augmente `generation.maxTokens` ou découpe la demande.
