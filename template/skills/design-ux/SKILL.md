---
name: design-ux
description: Pose le travail UX avant tout visuel — les personnes, leurs jobs (ce qu'elles veulent accomplir), les contextes d'usage (mains, yeux, attention, environnement) et leurs seuils, l'architecture et la hiérarchie de chaque écran, les états, l'accessibilité, et des flux testables à budget de gestes que getdesign joue ensuite sur chaque rendu. À utiliser après le brief et avant le concept, quand une app a un usage contraint (conduite, une main, debout, nuit…), quand les parcours semblent laborieux, ou pour auditer l'UX d'un prototype ou d'une app existante.
---

# UX d'abord

On ne dessine pas pour dessiner. Un écran beau qui ajoute un geste, cache l'action principale ou oblige à lire quand les yeux sont pris est un mauvais écran. Ce skill écrit `design/ux.md` (le raisonnement) et `design/ux.json` (la spec testable). Ensuite, **chaque rendu est joué contre ces flux** : `getdesign ux jouer`, `getdesign check --parcours`, et la critique Gemini juge `sert_les_besoins`.

Il ne choisit ni couleurs, ni polices, ni style. Il dit ce que le design doit permettre, en combien de gestes, dans quelle situation.

## 1. Lire avant de demander (5 min)
`design_context` (ou `brief.md`, `cahier-des-charges.md`, `parcours.md`, `vision.md`), puis **le code de l'app** s'il existe : routes, écrans, modèles de données, réglages, ce que l'app sait déjà de la personne (dernière position, préférences, historique). Ce que l'app sait permet de supprimer des choix. Si une app ou un prototype existe déjà, joue-le (navigateur, `getdesign check --parcours`) et note chaque geste du chemin principal.

## 2. Les personnes, par leur situation (dans `ux.md`)
2 ou 3 profils au plus, décrits par ce qui change le design : moment de la journée, fréquence, habitude, compétence, limite (vue, motricité, langue, fatigue). Pas de fiche marketing (âge, hobbies) : seulement ce qui influe sur un geste ou une décision.

## 3. Les jobs : ce qu'elles veulent accomplir
Format : **« Quand <situation>, je veux <ce que j'accomplis>, pour <le progrès attendu> »**. Un job ne parle jamais de l'interface (`ux job add` refuse « ouvrir l'app », « voir l'écran »). Classe-les ; le job n° 1 est `--priorite 1`, et il doit être joué par un flux.
```bash
getdesign ux job add --id reprendre --qui "conducteur" --quand "…" --veux "…" --pour "…" --priorite 1
```

## 4. Les contextes d'usage : ce qui est pris, ce qui reste
Forme du raisonnement, pour chaque situation réelle : passe en revue les ressources de la personne (**mains, yeux, attention, temps, environnement, réseau**). Ce qui est pris **interdit** des interactions (lire un paragraphe, viser une petite cible, taper du texte, choisir dans une longue liste). Ce qui reste libre devient **le canal** (un grand geste, la voix, le son, l'haptique, un retour visible de loin). Un contexte très contraint n'est souvent pas « le même écran en plus gros » : c'est un **mode à part**, avec sa propre architecture réduite au job, et une sortie évidente.
```bash
getdesign ux contexte add --nom "En conduite" --id voiture --mains occupees --yeux occupes --attention partielle --activer "#voiture"
```
Les contraintes donnent des seuils mesurés, affichés à l'ajout (mains occupées → cibles ≥ 60 px, aucune saisie ; yeux occupés → texte ≥ 20 px, 4 actions visibles au plus ; une main → cibles en bas, à portée du pouce ; nuit → thème sombre émulé). Surcharge-les si le contexte l'exige (`--cible-min 72`, `--texte-min 24`, `--actions-max 3`). `--activer` dit comment le prototype entre dans ce mode : un hash (`#voiture`) ou le libellé d'un bouton (ce geste ne compte pas dans le budget).

## 5. Architecture : le chemin le plus court vers le job n° 1
Dans `ux.md` → « Architecture et parcours », puis un `##` par flux dans `parcours.md` (même nom que dans `ux.json`).
- **Budget de gestes** : le job prioritaire ≤ 2 gestes depuis l'ouverture ; une reprise ≤ 1 ; un défilement pour atteindre la cible compte pour un geste.
- **Défauts intelligents** : l'app reprend là où on était, pré-remplit, propose le plus probable. Chaque choix supprimé vaut mieux qu'un choix bien dessiné.
- **Moins de choix à la fois** (Hick), **cibles grandes et proches** de la main (Fitts), **reconnaître plutôt que se souvenir**, **révélation progressive** (le rare est enfoui, le fréquent est à 1 geste), **annuler plutôt que confirmer** (un toast « Annuler » coûte 0 geste, une boîte de confirmation en coûte 1 à chaque fois).
- Ce qui peut disparaître : écrans d'onboarding, étapes de choix évitables, réglages exposés trop tôt.

## 6. Hiérarchie de chaque écran clé
Pour chaque écran : **ce qu'on doit saisir en 1 seconde** et **une seule action principale** (son libellé ou aria-label exact). `ux jouer` vérifie qu'elle est dans la vue et qu'aucune autre cible hors navigation n'est plus grosse qu'elle.
```bash
getdesign ux ecran add --nom "Voiture" --voir "la sourate en cours et sa position" --action "Reprendre"
```

## 7. États, accessibilité
Dans `ux.md` : premier lancement, vide, chargement, erreur, hors ligne, succès, interruption (appel, notification, perte de réseau) ; et pour chacun ce que voit la personne et ce qu'elle peut faire. Accessibilité : chaque contrôle a un nom (lecteur d'écran, commande vocale : `ux jouer` le vérifie), taille de texte, contraste, mouvement réduit, une main. Les 3 cas limites du prototype (`data-cas`) en découlent.

## 8. Critères de succès → flux testables
Chaque critère est une phrase vérifiable (« en conduite, reprendre l'écoute en 1 geste, sans lire »), et devient un flux :
```bash
getdesign ux flux add --nom "Reprendre en conduite" --job reprendre --contexte voiture \
  --etape "Voiture > Reprendre" --budget 1 --succes "En lecture" --critere "en conduite, reprendre l'écoute en 1 geste, sans lire"
```
- `--etape "Écran > cible"` : la cible est le libellé visible, l'aria-label ou un sélecteur CSS ; une étape = un geste.
- `--succes` : un texte visible à la fin, ou un sélecteur (`[data-ux-succes="reprise"]`).
- `--depart "#hash"` : point d'entrée si le flux ne part pas de l'ouverture.
`ux flux add` refuse un flux sans job, sans budget, sans succès ou dont les étapes dépassent déjà le budget.

## 9. Questions à l'utilisateur (seulement ce que tu ne peux pas déduire)
Avec l'outil de questions, **4 au plus par appel**, chacune avec des propositions et la plus probable marquée « (Recommandé) » : le job n° 1, les situations réelles d'usage (où, avec quoi dans les mains), ce qui coûte aujourd'hui. N'attends pas la réponse pour écrire ce qui est déjà sûr ; marque le reste `_À confirmer_`.

## 10. Valider puis enchaîner
```bash
getdesign ux        # code 1 s'il manque ux.md, un job, un flux, ou si le job prioritaire n'est pas joué
```
Résume à l'utilisateur en 5 lignes : le job n° 1, les contextes et ce qu'ils interdisent, le chemin le plus court (en gestes), ce qui disparaît, les critères. Puis `/design-concept` : le concept et le moment signature se posent **sur** ces flux, jamais en ajoutant un geste au job prioritaire.

## Contrat avec le prototype (pour que les flux se jouent)
- Chaque écran porte `data-screen="<nom>"` (le même que dans `ux.json` et `parcours.md`).
- Chaque contrôle a un nom : texte visible ou `aria-label` (les icônes seules aussi).
- Un mode de contexte s'ouvre par un hash ou un bouton nommé (`--activer`).
- Le succès est visible : texte, état (`aria-pressed`, libellé qui change) ou `data-ux-succes`.
```bash
getdesign ux jouer design/work/prototype-v1.html     # ou une version : getdesign ux jouer <version>
```
Gestes contre budget, cibles et texte face aux seuils du contexte, nombre d'actions visibles, champ à taper interdit, nom accessible, action principale, succès atteint. Une erreur UX se corrige **avant** la critique et avant toute finition visuelle.

## Audit d'un rendu ou d'une app existante
1. `getdesign ux jouer` (et `check --parcours`).
2. **Parcours cognitif**, étape par étape du flux : la personne sait-elle quoi faire ? Voit-elle l'action ? Comprend-elle que ça a marché ? Peut-elle revenir en arrière ? Chaque « non » est une friction, notée avec l'étape et l'écran.
3. Propose 3 à 5 corrections, d'abord celles qui retirent un geste, un choix ou une lecture ; puis celles de hiérarchie. Les décisions durables vont dans `rules.md`.

## Règles
- Les exemples (conduite, une main…) sont des formes de raisonnement, pas des solutions : pars des situations réelles de CE produit.
- Un besoin non écrit n'existe pas pour le rendu : s'il compte, il a un flux.
- Ne contredis jamais une décision de l'utilisateur sans le dire ; signale les contradictions entre le brief et ce que montrent le code ou l'app existante.
