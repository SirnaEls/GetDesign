# Archétype : Immersif média

La retenue protège le spectacle : le squelette se tait pour que l'image, la couleur et le mouvement frappent fort sans kitsch.

## Tokens visuels
- Fond et neutres sombres ou clairs, peu importe ; la couleur vivante vient du média actif : `--media-ambient` (extraite de l'image, voir primitifs), jamais une teinte posée d'avance.
- Contrôles flottants en verre (flou 20-30 px, filet intérieur 1 px blanc 8-12 %), réduits à l'essentiel.
- Rayons généreux pour les médias (20-32 px), pilules pour les contrôles.
- Typo : display 40-72 px serré (−2 %), contrôles 13-15 px. Le contraste d'échelle fait la hiérarchie.

## Image
Vraies images du produit (pochettes, photos, lieux), plein cadre ou à bords généreux. Texte sur image toujours sur un scrim calibré (dégradé linéaire noir 0 → 60 % sur le tiers où vit le texte), contraste AA mesuré.

## Grammaire de motion
- Signature : transition partagée carte → plein écran (View Transitions ou FLIP), `var(--ease-spring)` sur `var(--duration-spring)`.
- Réponse au toucher : échelle 0,97 en 100 ms, retour en ressort. Scroll : l'en-tête se condense, le média se parallaxe à 0,3 au plus.
- Tout le reste : 160-280 ms, `var(--ease-out)`. Fallback reduced-motion : fondu 150 ms à la place de tout déplacement.

## Interdits propres
Easing générique sur les transitions principales, texte brut sur image, halo décoratif sans lien avec le média, animation qui retarde une action, rebonds partout.

## Critères de réussite (mesurés)
Le média occupe ≥ 40 % du premier écran ; ≤ 3 plans ; 1 moment signature par flux clé, spécifié et marqué ; contraste AA sur chaque texte posé sur image (`getdesign check`).
