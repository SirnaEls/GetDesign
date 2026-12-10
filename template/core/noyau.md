# Noyau getdesign (méthode, identique pour tout projet)

Le noyau ne dit rien du style : il dit comment travailler. Le style vient de l'archétype actif.

## 1. Composants primitifs codés avant les écrans
Les primitifs de l'archétype (en-tête, liste, formulaire, bouton, état vide/erreur) sont la grammaire : un écran nouveau les compose, il n'en réinvente pas. Un composant absent se dérive d'eux (mêmes tokens, mêmes rayons, même rythme), jamais d'un réflexe générique.

## 2. Vrai contenu et 3 cas limites, dès la v1
Données réelles du produit, jamais de lorem ni de chiffres ronds. Chaque prototype montre, marqués en HTML :
- `data-cas="titre-long"` : l'intitulé le plus long des vraies données (contenu dynamique : `data-cas-texte="…"` l'injecte pour la mesure), sans débordement ni coupure muette ;
- `data-cas="vide"` : l'état vide, une phrase utile et une action ;
- `data-cas="erreur"` : l'erreur, ce qui s'est passé, quoi faire, `role="alert"` ou une action de reprise.

## 3. Critères mécaniques, pas d'adjectifs
Densité, séparation (espace ou filets), contraste de l'action primaire : décrits en mesures. Grille et échelle d'espacement des tokens, contraste AA mesuré, cibles ≥ 44 px sur mobile, focus visible.

## 4. Moment signature : au plus 1 par flux clé
Spécifié dans `design/signatures.json` (4 champs : déclencheur, mécanique exacte, physique/durée, fallback reduced-motion), marqué `data-signature="<id>"` sur l'élément animé et `data-signature-trigger="<id>"` sur ce qui le déclenche. Rien d'autre ne bouge de façon démonstrative.

## 5. Passe de finition par soustraction, prouvée
Une passe à part, après que tout marche : `getdesign finition start` → retirer → `getdesign finition coupe` pour chaque retrait → `getdesign finition valider`. Refusée sans au moins 3 coupes vérifiées dans le code (conteneurs, bordures, ombres, texte, décor) ni les 3 cas limites.
