---
name: design-research
description: Recherche de références autonome à partir du seul contexte du projet — ramène d'abord les écrans réels des meilleures apps publiées (App Store, Google Play) comme barre de niveau produit, puis trouve sur le web des sites et apps à l'UI exceptionnelle (Awwwards, Godly, Siteinspire, Mobbin, Apple Design Awards…) hors catégorie, les scrape (captures, typo, couleurs, mouvement mesurés), en extrait composants, principes, palettes et animations, garde le meilleur dans la banque partagée entre projets et l'apporte au moodboard. À utiliser après /design-concept et avant toute comparaison, sans attendre de références de l'utilisateur.
---

# Recherche autonome

L'utilisateur ne te donne pas d'apps à imiter : c'est ton travail de trouver ce qui est au-dessus du lot et qui sert SON concept. Copier la catégorie (les concurrents) donne exactement ce qu'un LLM fait en un prompt. La qualité vient d'ailleurs : des sites et apps d'autres domaines choisis pour une qualité précise, dont on reprend des principes, des mesures et des techniques, jamais le code, les textes ni les visuels.

Deux choses différentes à ramener, et il faut les deux : **la barre de niveau produit** (écrans réels des meilleures apps publiées : c'est ce qui fait sortir une v1 au niveau d'une vraie app de 2026 au lieu d'une maquette) et **la matière** (sites et objets hors catégorie : c'est ce qui la rend singulière).

Outils : ta recherche web (WebSearch, WebFetch) et, pour scraper et ranger, le serveur MCP `getdesign` (`design_context`, `apps_search`, `apps_add`, `bank_search`, `bank_scrape`, `bank_get`, `bank_add_item`, `bank_rate_site`, `bank_use`). Sans MCP, la CLI fait la même chose : `getdesign scrape`, `getdesign bank search|show|add|rate|reject|use`. Le scraping ouvre la page dans Chrome headless (installé sur la machine) : rien à payer, aucune API.

## Passe 0 : contexte et banque
1. Lis le contexte (`design_context`, ou `design/concept.md`, `brief.md`, `vision.md`, `parcours.md`, `cahier-des-charges.md`). Si `concept.md` est vide, lance d'abord `/design-concept` : sans lui, tu chercherais la catégorie.
2. Cherche d'abord dans la banque avec les **qualités** du concept (`bank_search "typographie monumentale silence"`, `bank_search "révélation lente" --type motion`…). Ce qui y est déjà et qui colle se réutilise tel quel (passe 4). Dis combien tu as trouvé.

## Passe 1 : le plan (dans `design/research/plan.md`)
Transforme les qualités du concept en 8 à 12 requêtes de recherche, réparties en cercles :
- **Hors catégorie (la matière, environ 40 % de l'effort ; la barre de niveau produit de la passe 1 bis en prend autant)** : sites et apps d'autres domaines qui excellent sur une qualité du concept. Musées, maisons d'édition, studios, marques de luxe ou d'objets, portfolios primés, expériences sonores, apps d'Apple Design Awards… Pour une app d'écoute du Coran par exemple : « silence et voix » → sites d'expositions sonores, de labels de musique contemplative ; « calligraphie monumentale » → fonderies arabes, archives de manuscrits numérisés ; « la nuit, une seule lumière » → sites éditoriaux sombres primés.
- **Produit** : écrans d'apps en production qui résolvent le même problème d'interface (lecteur long, liste dense, reprise), quel que soit leur domaine.
- **Domaine** : la matière culturelle du sujet (typographie, objets, art, artisanat, archives), pour un vocabulaire juste et non cliché.
- **Catégorie** : 1 ou 2 concurrents au plus, comme version à battre (verdict avoid).
Pour chaque écran du parcours, note la question de design qu'il pose et le cercle qui y répondra.

## Passe 1 bis : la barre de niveau produit (apps publiées, sans clé)
Avant les sites : 4 à 8 apps publiées dont les écrans fixent le niveau. Deux familles :
- **Les meilleures de la catégorie** (2 ou 3) : pas pour les copier, pour savoir ce que l'utilisateur a déjà dans sa poche et qu'il faut dépasser.
- **Les meilleures des usages voisins** (3 à 5) : celles qui font le même GESTE d'interface au plus haut niveau. Méthode : nomme le geste principal (écouter longtemps, saisir vite, parcourir un catalogue, suivre une progression…), puis cherche les apps qui excellent sur CE geste, quelle que soit leur catégorie. Trouve-les à partir du brief de ce projet, pas d'une liste toute faite : une même liste d'apps pour tous les projets d'un domaine les ferait converger.
```
apps_search { query: "music player", store: "apple" }      # ou : getdesign apps search "music player"
apps_add { app: "apple:1108187390", why: "mini-lecteur en verre au-dessus d'une barre flottante, couleur tirée de la pochette", use: true, screen: "Lecteur" }
# ou : getdesign apps add apple:1108187390 --why "…" --use --screen "Lecteur"
```
Cherche surtout par NOM d'app de référence (« spotify », « calm », « headspace », « pocket casts ») : un terme générique (« music player ») remonte surtout des clones médiocres. Les apps intégrées au système (Apple Music, Podcasts) ne sont pas sur le store : prends leurs équivalents publiés. Choisis sur les ÉCRANS (regarde-les), pas sur la note : les captures du store sont du marketing, lis l'écran qu'elles montrent, pas le slogan. Pour chaque app gardée, extrais 1 à 3 éléments de niveau produit avec `bank_add_item` (`shot: "screen-03.jpg"`, types navigation, component, layout, interaction) : navigation, élément persistant, en-tête, carte, transition, densité. Note ce que la barre a en commun dans `analysis.md` (section **Niveau produit**) : c'est le plancher d'exécution de la v1, voir `design-savoir-faire/niveau-produit.md`.

## Passe 2 : trouver les sites
Où chercher, avec ta recherche web :
- Galeries primées : Awwwards (Sites of the Day, Honors, collections et tags), Godly, Siteinspire, Land-book, Lapa Ninja, Minimal Gallery, One Page Love, Hoverstat.es, Httpster ; Codrops pour les techniques de mouvement.
- Apps : lauréats et finalistes des Apple Design Awards, sélections App Store, Mobbin, Screensdesign, Refero (sans contourner une connexion : à défaut, les captures de l'App Store et le site de l'app).
- Typographie : Fonts In Use, fonderies (Klim, Commercial Type, Grilli Type, Pangram Pangram, Production Type ; pour l'arabe : 29LT, Arabic Type, TPTQ Arabic).
Sur une page de galerie, récupère l'URL du **site lui-même** (WebFetch sur la fiche de la galerie) : c'est lui qu'on scrape, pas la galerie.
Filtre avant de scraper : récompense ou sélection éditoriale, une qualité du concept clairement présente, pas un template. Vise 10 à 15 candidats.

## Passe 3 : scraper, regarder, trier
```
bank_scrape { url, why: "ce qu'il apporte au concept", circle: "hors-categorie", mood: [...], tags: [...], source: "awwwards" }
# ou : getdesign scrape <url> --why "…" --circle hors-categorie --mood calme,monumental --source awwwards
```
Chaque scrape rend une fiche mesurée (typo réellement rendue et son échelle, couleurs pondérées, rayons, espacements, transitions et animations avec durées et courbes, bibliothèques comme GSAP, Lenis, Three.js, Lottie, effets) et des captures : héros desktop, chaque grande section, mobile.
**Regarde vraiment les captures** (`bank_get`, ou lis les .jpg). Puis tranche :
- exceptionnel et utile au concept → note-le (`bank_rate_site` score 4 ou 5) et passe à l'extraction ;
- correct mais pas au-dessus du lot, ou capture ratée (bannière, écran vide, connexion) → `verdict: reject`. Une banque moyenne ne sert à rien.
Garde au moins 4 apps publiées (passe 1 bis), 4 sites hors catégorie et 2 références de domaine.

## Passe 4 : extraire les éléments (le plus important)
Pour chaque site gardé, 1 à 4 éléments, chacun le meilleur de ce qu'il montre :
```
bank_add_item { site, type: "typo|layout|component|motion|interaction|palette|texture|imagery|navigation|principle",
  name: "Titre monumental serré", shot: "section-02.jpg",
  spec: "Serif 180 px, interligne 0.85, interlettrage -0.04em, un mot par ligne, 120 px de marge haute",
  why: "le texte devient un objet, le vide autour fait le silence",
  transpose: "un seul mot ou nom très grand, seul à l'écran, au moment clé" , mood: [...], screens: [...] }
```
- `spec` reprend les **mesures de la fiche** (px, em, ms, courbes cubic-bezier, hex). Pas de mesure = élément inutile.
- `transpose` est générique (la banque sert à d'autres projets) : le principe, pas ce projet.
- Pour le mouvement : déclencheur → effet → durée → courbe, et la technique (CSS, GSAP, scroll-timeline…).
Puis apporte-les au projet et dis comment ils servent ICI :
```
bank_use { ids: [...], screen: "Accueil" }        # ou : getdesign bank use <ids> --screen "Accueil"
getdesign refs set <id> --pattern "… → chez nous : le nom de la sourate en arabe, 120 px, seul pendant la lecture"
```
Ajoute 1 ou 2 contre-exemples de la catégorie (`getdesign import <url> --kind screen --circle categorie --verdict avoid --avoid "…"`).

## Passe 5 : images de contenu réelles
Si le produit montre des photos, pochettes, portraits ou illustrations, récupère de vraies images (`getdesign assets add <url|fichier> --role "…" --credit "…"`), libres de droits ou fournies par l'utilisateur, source notée.

## Passe 6 : synthèse
Réécris `design/moodboard/analysis.md` :
- **Par écran** : 2 ou 3 façons différentes de le résoudre, chacune ancrée dans des références (ids).
- **Le moment signature** : 2 ou 3 façons de le mettre en scène avec les techniques trouvées (durées, courbes, ce qui bouge).
- **Niveau produit** : ce que font toutes les apps de la barre (navigation, élément persistant, images, transitions, densité), avec leurs mesures. C'est le plancher de la v1.
- **Système** : couples de polices candidats (latin et écriture non latine si besoin), échelles mesurées, palettes candidates, vocabulaire de mouvement (durées, courbes), matière.
- **Tensions à arbitrer**.
Ne réduis pas tout à une réponse moyenne : les directions de `/design-compare` reçoivent les références brutes et feront chacune leur lecture.

## Fin
Relance `getdesign research` jusqu'à « ✓ Recherche suffisante ». Montre à l'utilisateur, en 5 lignes, les 3 à 5 trouvailles les plus fortes (nom, lien, ce qu'on en prend), puis enchaîne sur `/design-craft` (prototype complet) ; `/design-compare` reste une option pour explorer une direction alternative.

## Règles
- On s'inspire des principes, des mesures et des techniques ; on ne recopie jamais le code, les textes, les images ni les logos d'un site.
- Une page publique par site suffit (la page d'accueil ou la page la plus représentative) ; pas de contournement de connexion ni de paywall, pas de crawl massif.
- Ne propose rien que tu n'as pas regardé.
