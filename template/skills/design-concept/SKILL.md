---
name: design-concept
description: Pose le concept du produit avant toute recherche visuelle — l'idée, le territoire, le moment signature, la version à battre (ce qu'un simple prompt donnerait) et les qualités à chercher dans les références. À utiliser après le brief et avant /design-research, ou quand les propositions sont propres mais banales.
---

# Concept

Une interface qu'on retient part d'une idée, pas d'une liste d'écrans. Sans concept, la recherche copie la catégorie (les concurrents, eux-mêmes moyens) et le rendu ressemble à ce que n'importe quel LLM ferait en un prompt. Ce skill écrit `design/concept.md`. Il ne choisit ni couleurs, ni polices, ni famille de style : ça, ce sont les directions qui l'interprètent ensuite.

## Étapes
1. Lis `design/brief.md`, `vision.md`, `parcours.md`, `cahier-des-charges.md`, `rules.md` et, s'il existe, `taste.md`. Si le brief est vide, propose d'abord `/design-brief`.
2. **Écris la version à battre, en premier.** Décris précisément l'interface qu'un LLM produirait avec un simple prompt (« fais-moi une app de … soignée ») : fond, structure de l'accueil, composants, accent, typo, navigation, clichés du secteur. Sois concret et honnête : c'est le plancher, et ce qui en vient par réflexe sera refusé par le critique. **Attention** : la version à battre se définit par ses clichés du sujet (couleurs et motifs attendus, copy générique, structure de catalogue sans idée), pas par les codes des meilleures apps. Ne mets pas « mini-lecteur flottant », « barre en verre », « grandes photos » ou « transitions » dans le plancher : ce sont des codes produit que la v1 doit maîtriser (voir `design-savoir-faire/niveau-produit.md`), et les interdire donne des maquettes austères.
3. **Cherche 3 territoires** très différents (un objet, un lieu, un geste, une matière, une époque, un rituel, une pratique artistique) qui pourraient porter le produit. Pour chacun, une phrase : ce qu'il raconte, ce qu'il donnerait à l'écran. Garde le plus fort et le plus juste pour la cible (pas le plus spectaculaire), et dis à l'utilisateur lequel tu as retenu et pourquoi, en une ligne chacun. Il peut te réorienter ; ne l'attends pas pour continuer.
4. **Le moment signature** : un instant précis du parcours où l'utilisateur se dit « ah » (le premier usage, la fin d'une séance, le retour après une absence, l'ouverture à un moment précis de la journée…). Décris ce qui se passe à l'écran, combien de temps, et ce qu'on ressent. Il doit être réalisable en HTML, CSS et un peu de JS.
5. **Les qualités à chercher** : 8 à 12 qualités et techniques visuelles, pas des catégories de produit (« typographie monumentale qui laisse respirer », « défilement lent qui révèle », « matière papier, grain », « une seule lumière dans le noir », « interface qui s'efface pendant l'écoute »). C'est avec elles que `/design-research` cherchera hors catégorie.
6. **Ce qu'on s'interdit** : clichés du secteur, tics d'IA (dégradé violet, cartes identiques sans image, verre posé sur du contenu qui ne flotte pas, emoji en icônes…), solutions de facilité propres à ce produit. Le concept est une idée à porter AU NIVEAU des meilleures apps, pas un renoncement à leurs codes : une idée forte rendue en noir et filets reste une maquette.
7. Écris `design/concept.md` (garde ses titres de section), puis lance `getdesign concept check` : il compare ton concept à ceux que getdesign a déjà produits sur d'autres projets (mêmes idées, mêmes images, même territoire) et cherche les clichés du sujet dans le concept et dans la palette des tokens. Une ressemblance n'est pas un détail : getdesign recycle sinon ses meilleures idées d'un projet à l'autre et tous les projets d'un domaine convergent. Change l'idée, puis résume à l'utilisateur en 4 lignes : l'idée, le territoire, le moment signature, la version à battre. Propose `/design-research`.

## Règles
- Les exemples de ce skill sont des formes, pas des réponses. Ne pars jamais d'un concept vu ailleurs (un autre projet, un exemple d'un skill) : pars du brief.
- Interdits explicites, à écrire dans « Ce qu'on s'interdit » : les clichés du sujet (pour une app religieuse : or, vert, motifs géométriques, croissants ; à adapter au domaine) et le tic des étiquettes mono entre crochets.
- Une idée tient en une phrase. Si elle en demande trois, elle n'est pas encore trouvée.
- Le concept sert le produit et sa cible : une app de prière, de finance ou de jeu n'appelle pas le même risque. Audacieux ne veut pas dire décoratif.
- Pas de nom de marque à imiter dans le concept : il tirerait toutes les directions vers le même look.
- Si `vision.md` contient déjà une direction retenue, le concept peut la confirmer ou la questionner : dis-le explicitement, ne l'écrase pas en silence.
