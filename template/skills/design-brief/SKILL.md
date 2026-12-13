---
name: design-brief
description: Pose ou met à jour la vision design du projet (brief, vision, cahier des charges, parcours utilisateurs) dans design/. À utiliser au démarrage d'un projet, quand l'utilisateur partage un cahier des charges, ou quand la cible ou le positionnement change.
---

# Brief et vision

Objectif : que n'importe quelle IA qui lit `design/` comprenne le produit, la cible et la direction aussi bien que le fondateur.

## Étapes

1. Lis ce qui existe : `design/brief.md`, `vision.md`, `cahier-des-charges.md`, `parcours.md`, et le code de l'app (README, routes, modèles de données) pour ne pas poser de questions dont la réponse est déjà là.
2. Si l'utilisateur a fourni un cahier des charges (fichier, texte collé, lien), structure-le dans `cahier-des-charges.md` sans perdre d'information.
3. Pose les questions manquantes avec l'outil de questions (AskUserQuestion), **4 questions maximum par appel** (limite de l'outil : au-delà, l'appel échoue). S'il en reste, fais un second tour. Chaque question est concrète, avec des propositions de réponse, la plus probable marquée « (Recommandé) ». Priorité :
   - Le produit en une phrase, la cible, le contexte d'usage.
   - Trois mots pour le ressenti (si l'utilisateur n'en choisit que deux, propose le troisième et marque-le `_À confirmer_`), et ce que le produit ne doit surtout pas évoquer.
   - Des produits/marques admirés (même hors du secteur) et pourquoi.
   - Les 2 ou 3 parcours qui comptent le plus (choix multiple).
   - À quoi on reconnaîtra que le design est réussi.
4. Rédige ou mets à jour les fichiers. Style : phrases courtes, concrètes, aucun jargon marketing. Chaque parcours liste ses étapes et l'écran correspondant.
5. Termine en résumant en 5 lignes ce que tu as compris, et propose la suite : `/design-ux` (pour qui, pour faire quoi, dans quelle situation, en combien de gestes : les flux que chaque rendu devra passer), puis `/design-concept` (l'idée et le moment signature), puis `/design-research`, qui cherche les références tout seul.

## Règles
- Le brief dit ce qu'est le produit ; le détail des besoins (jobs, contextes d'usage, budgets de gestes, hiérarchie des écrans) va dans `ux.md` et `ux.json` par `/design-ux`. Ne le duplique pas ici.
- N'écrase jamais une décision existante sans le dire ; signale les contradictions.
- Si une info est inconnue, écris `_À confirmer_` plutôt que d'inventer.
