---
name: design-iterate
description: Itère sur la proposition choisie, version après version (v2, v3, v4…), à partir des retours de l'utilisateur, en gardant tout ce qu'il n'a pas remis en cause et en cumulant ses décisions, jusqu'à la version finale. À utiliser dès qu'une direction est choisie ou gardée et que l'utilisateur dit ce qu'il veut changer.
---

# Itérations

Après `/design-compare`, on n'explore plus : on affine une direction. Chaque retour de l'utilisateur donne une nouvelle version dans le même dossier (`v2.html`, `v3.html`…), capturée, avec l'historique des retours dans `meta.json` → `iterations`. Le Studio les affiche à la suite (Propositions), avec un champ « Ton retour » et un bouton « Itérer ».

## Trouver la base
- La dernière itération de la version en cours, sinon le choix final (`adopted`), sinon la proposition gardée. `getdesign project` et `meta.json` le disent.
- Lis toute la lignée avant de toucher quoi que ce soit : `meta.json` → `iterations` (chaque retour déjà appliqué), la lecture de la direction (`readings`), `design/concept.md`, et regarde la capture de la base (`vN.png`).

## Produire la version suivante
Deux façons ; par défaut, quand l'utilisateur te parle ici, fais-la toi-même (plus rapide, aucun coût d'API) :
1. **Toi (Claude Code)** : copie la base, applique le retour, puis enregistre :
   ```bash
   getdesign iterate <version> "<le retour de l'utilisateur, tel quel>" --file design/work/vN.html --by claude
   ```
   La commande range le fichier en `vN.html`, met à jour l'historique et fait la capture.
2. **Gemini** : `getdesign iterate "<retour>"` (ou le bouton « Itérer » du Studio). Il reçoit le contexte, la lecture, la version actuelle (code et capture) et tous les retours précédents.

Dans les deux cas :
- Applique le retour pleinement : « plus grand » veut dire franchement plus grand. Ne fais pas la moitié du chemin.
- Charge le savoir-faire du retour, et seulement celui-là : un retour sur les titres → `design-savoir-faire/typographie.md`, sur l'entrée ou les transitions → `mouvement.md`, sur les couleurs → `couleur.md`, « ça fait IA » → `anti-slop.md`, « pas assez premium » → `finitions.md`. Pour une technique précise, `design-savoir-faire/externes/INDEX.md`. (Quand Gemini itère, getdesign lui joint le même fichier.)
- Ne change rien qu'il n'a pas demandé, sauf la finition (alignements, rythme, états, courbes d'animation) quand c'est cohérent.
- Ne défais jamais un retour précédent.
- S'il demande quelque chose de nouveau (« une transition plus marquante », « plus de matière »), cherche d'abord dans la banque (`bank_search "…" --type motion`) et appuie-toi sur un élément mesuré plutôt que d'inventer.
- Tokens : reste dans les variables ; si la direction évolue (nouvelle couleur), mets à jour le bloc `:root` de la version et dis-le.

## Après chaque version
1. Regarde la capture (`design/versions/<version>/vN.png`). Vérifie point par point que le retour est appliqué et que rien d'autre n'a régressé.
2. Dis à l'utilisateur, en 2 ou 3 lignes, ce qui a changé, et rappelle qu'il peut répondre ici ou dans le Studio.
3. Si une décision est durable (« jamais de doré », « l'arabe toujours sur la ligne de base »), ajoute-la à `rules.md` → « Règles du projet ».

## Version finale
Quand l'utilisateur dit que c'est bon : `getdesign adopt <version> vN.html --direction` (palette, typo et polices passent dans les tokens), puis `getdesign components` pour ses composants, puis `design-apply` pour l'implémenter dans l'app (en traduisant le HTML vers les composants du projet). Propose de garder la version dans la bibliothèque (`getdesign library save <version> vN.html`) et d'en extraire 1 ou 2 éléments pour la banque s'ils sont exceptionnels.
