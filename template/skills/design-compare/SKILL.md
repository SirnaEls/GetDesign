---
name: design-compare
description: En option, après /design-craft : fait explorer par Gemini une direction alternative (1 par défaut, jusqu'à 6 avec --directions) à celle que Claude Code a travaillée, ou plusieurs directions vraiment différentes, chacune selon sa propre lecture du même contexte (familles, structures, palettes et typos différentes), avec coût estimé, rendu réel, juge de divergence, critique comparative, puis fusion de ce que l'utilisateur a choisi. À utiliser pour explorer une direction, un écran clé ou un composant quand l'utilisateur veut plusieurs options.
---

# Exploration Gemini (option)

Pour une v1 premium, la voie par défaut est `/design-craft` : une seule direction rendue par Claude Code, poussée en plusieurs passes face aux références de niveau. Gemini reste la critique externe (`getdesign critique`). La comparaison sert quand l'utilisateur veut voir une autre piste : par défaut UNE direction Gemini, qui lit la direction d'atelier du même écran (`--screen`) et doit s'en écarter. `--directions 3` pour en voir plusieurs. Elle coûte des appels API (coût estimé avant).

## Avant de lancer
1. `design/concept.md` doit être rempli (`/design-concept`) et `getdesign research` doit passer (`/design-research`, autonome). Sinon les trois directions retombent sur la version à battre : ce qu'un simple prompt aurait donné.
2. Rédige une demande qui décrit **l'écran et son contenu, pas le design** : à qui il sert, à quel moment, quelles données réelles, quelle action principale, quel format.
   - Bon : « Accueil pour un pratiquant qui ouvre l'app pour lancer vite une sourate : reprise de la dernière écoute (Mishary Alafasy, Al-Kahf, 12:40 sur 24:18), 8 récitateurs, navigation basse Accueil, Recherche, Favoris. Mobile 390px. »
   - Mauvais : ajouter « fond #090a0b, accent #d9b36c, Literata, rayons 8-14px, structure hero + liste ». Les trois directions exécutent alors la même consigne et rendent la même chose. Les choix de design vont dans `tokens.json` et `rules.md`, pas dans la demande.
   - Une contrainte vraiment dure (accessibilité, contenu obligatoire, interdit culturel) a sa place dans la demande ou dans `rules.md`.

## Lancer
```bash
getdesign estimate "<demande>"                    # coût estimé, sans rien lancer
getdesign compare "<demande>" --screen Accueil    # 1 direction Gemini, alternative à l'atelier du même écran
getdesign compare "<demande>" --directions 3     # 3 directions Gemini : lectures, rendus, captures, divergence, critique
getdesign compare "<demande>" --screen "Accueil"  # écran du parcours : range la comparaison avec celles du même écran
getdesign compare "<demande>" --pro render        # modèle puissant (models.geminiPro) pour les rendus
```
Seule la clé `GEMINI_API_KEY` est nécessaire ; Claude et GPT sont désactivés (ne les propose pas). Annonce le coût estimé à l'utilisateur avant de lancer ; si `generation.maxCostUsd` bloque, demande-lui avant d'ajouter `--yes`. Une comparaison prend plusieurs minutes : lance-la en arrière-plan et attends sa fin. Lance-les l'une après l'autre (quotas API). Options : `--directions`, `--pro`, `--yes`, `--label`, `--no-judge`, `--no-images`, `--no-diverge`, `--no-capture`. Avant la première, `getdesign doctor`.

Ce qui se passe :
1. **Lectures** : chaque direction écrit sa lecture du contexte (famille de design, ancrages dans les références, emprunts mesurés aux références de la banque, archétype de structure, palette, typo, matière, mouvement, signature, mise en scène du moment signature, et en quoi elle s'écarte de la version à battre). Le catalogue des familles (minimal, éditorial, brutaliste, chaleureux, premium sombre, ludique, dense et technique, organique, plus celles de l'utilisateur) est une palette d'options, pas une consigne. La 2e voit la 1re, la 3e les deux, et chacune doit proposer une autre lecture défendable : même famille, même archétype, mêmes ancrages, même palette ou même police de titres = relance. À partir de la 2e, la direction choisit sa famille parmi 3 familles pas encore prises (tirées au hasard), et la température monte (1.0, 1.35, 1.7).
2. **Goût et exploration** : les premières lectures reçoivent le goût appris sur ce projet (`design/taste.md`), à titre indicatif. La dernière est la **piste d'exploration** : elle ne le reçoit pas et doit choisir une famille que le projet ne favorise pas encore. C'est ce qui empêche l'outil de s'enfermer dans un style (`--no-explore` pour s'en passer).
3. **Rendus** : chaque direction rend sa propre lecture en HTML, avec les vraies images de `design/assets/`, et reçoit les garde-fous de SA famille (principes, pièges, références validées de la bibliothèque).
4. **Captures** : chaque proposition est capturée au format de la demande (`gemini-1.png`…) si Chrome, Edge ou Chromium est installé.
4 bis. **Juge de divergence** : il compare les captures ; deux rendus trop proches (≥ 7/10) → le plus tardif est refait une fois en gardant sa lecture (l'ancien va dans `_avant-divergence/`). `generation.divergence` : `"retry"` (défaut), `"flag"`, `"off"`.
5. **Critique visuelle, seuil exigeant** : chaque proposition est jugée seule, contre sa propre lecture, les pièges de sa famille, le concept et la version à battre (jamais contre les autres ni contre un idéal unique). Le critique voit aussi 2 ou 3 références de niveau (les meilleures images hors catégorie du moodboard) et note « face aux refs ». Elle est refaite une fois, en gardant sa lecture, si elle est banale (≥ 4/10), pas au niveau premium (< 7/10), sous les références (< 7/10, `generation.refsMin`) ou pas meilleure qu'un simple prompt ; l'ancienne va dans `_avant-critique/`. Seuils : `generation.criticThreshold` (4), `generation.premiumMin` (7). `generation.critic` : `"retry"` (défaut), `"flag"`, `"off"` ; `--no-critic`.
6. **Critique comparative** : le juge compare les rendus axe par axe dans `judge.md`. Il ne fusionne pas.

Tant que `tokens.json` est celui par défaut, chaque proposition définit sa palette. Une fois une direction posée, elles utilisent les tokens et signalent leurs écarts.

Résultats dans `design/versions/<date>-<label>/` : `readings.md`, `gemini-1.html`, `gemini-2.html`, `gemini-3.html`, les `.png`, `judge.md`, `meta.json` (avec `cost` : le coût réel). Le Studio les affiche côte à côte avec la lecture de chacune.

## Choisir, puis itérer
La comparaison est la v1. Dès que l'utilisateur garde ou choisit une direction, on passe à `/design-iterate` : v2, v3, v4… sur ses retours, jusqu'à la version finale. La fusion ci-dessous ne sert que s'il veut combiner deux directions avant d'itérer.

## Fusionner (facultatif)
1. L'utilisateur marque chaque proposition **Garder** ou **Rejeter** dans le Studio, avec **une phrase de raison** (`meta.json` → `feedback`). Chaque verdict nourrit `design/taste.md`, le goût de CE projet, rangé par famille. S'il te le dit dans le chat, écris-le dans le Studio à sa place ou passe-le à `fuse`. Une proposition gardée peut aller dans la bibliothèque partagée (bouton du Studio ou `getdesign library save`).
2. Résume en 3 lignes ce que disent la critique et ses retours, puis propose une combinaison concrète axe par axe.
3. Fusionne seulement ce qu'il a choisi :
   ```bash
   getdesign fuse --keep "structure:gemini-1,palette:gemini-3,typo:gemini-3,mouvement:gemini-2" --note "garder les portraits en grand"
   getdesign fuse              # sans --keep : les propositions « Garder », jamais les « Rejeter »
   ```
   Chaque fusion crée un nouveau fichier (`fusion.html`, `fusion-2.html`…), capturé aussi.
4. Quand l'utilisateur **choisit** une proposition (bouton « Choisir » du Studio, ou `getdesign adopt <version> <fichier>`), c'est le choix final de son écran ; la vue Projet du Studio et `getdesign project` le montrent.
   - Pour qu'elle devienne la direction de toute l'app (couleurs, typo, polices) : `getdesign adopt <version> <fichier> --direction` (annulable), puis `getdesign components` pour ses composants. Le Studio le fait tout seul pour le premier choix tant que les tokens sont ceux par défaut.
   - Les décisions durables vont dans `rules.md` ou `vision.md`.
   - Implémente-la dans l'app avec `design-apply` (en traduisant le HTML vers les composants du projet, pas en copiant-collant).

## Mesurer : le banc d'essai
Pour savoir si getdesign fait mieux qu'un prompt à froid sur ce projet :
```bash
getdesign bench --version <id>          # réutilise une comparaison ; sinon : getdesign bench "<demande>"
```
Une paire par modèle : la direction gardée (ou choisie) et un rendu à froid (même modèle, même demande, le brief seul) sont rangés sous A et B au hasard. L'utilisateur vote à l'aveugle dans l'onglet Banc d'essai ; l'origine s'affiche après. `getdesign bench score` donne le score cumulé. Ne vote jamais à sa place.

## En cas d'erreur
- **clé absente ou refusée** : `GEMINI_API_KEY` manque dans `.env` ou est invalide.
- **modèle inconnu** : change `models.gemini` (ou `geminiPro`) dans `design/design.config.json` ou dans le Studio, puis `getdesign doctor`.
- **quota épuisé** : crédit ou quota Google à vérifier (aistudio.google.com/usage). `getdesign doctor --live` le vérifie avant une série de comparaisons.
- **coût au-dessus du plafond** : propose moins de directions ou un modèle moins cher (Gemini 4 Hydrogen), ou demande l'accord de l'utilisateur pour `--yes`.
- **statut `interrupted`** : le processus a été arrêté (Ctrl+C, kill) ; relance la comparaison.
- **lecture illisible** : le modèle n'a pas rendu de JSON ; relance.
- **réponse coupée** : augmente `generation.maxTokens` ou découpe la demande.
