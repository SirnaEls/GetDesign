---
name: design-moodboard
description: Range et annote les références que l'utilisateur partage lui-même (liens, captures Pinterest, Instagram, X) dans design/moodboard. Pour chercher des références soi-même, utiliser design-research.
---

# Moodboard et analyse de références

Ce skill traite les références **apportées par l'utilisateur**. Pour chercher des références (écrans d'apps comparables, mouvement, typo, images de contenu), utilise `design-research` : il suit les mêmes règles d'annotation et vérifie le résultat avec `getdesign research`.

## Sources
- **Import manuel (prioritaire)** : captures et liens que l'utilisateur dépose dans le Studio (Moodboard, « Ajouter des liens » ou glisser-déposer) ou dans le chat. Pinterest, Instagram et X n'ont pas d'API ouverte : on passe par des captures, avec le lien comme source.
- **Import par lien** : pour un lien Behance, Dribbble, Mobbin, Godly ou un site quelconque, lance `getdesign import <url>…` (ou `getdesign import capture.png --url <lien>` pour une capture). La commande télécharge l'image (ou capture la page), le titre et les couleurs dominantes, et ajoute l'entrée dans `refs.json`. Ne modifie jamais `refs.json` à la main ni par script : `getdesign refs` liste les ids, `getdesign refs set <id> --keep "…" --avoid "…" --tags a,b` remplit les notes, `getdesign refs remove <id>` retire une référence et son image.
- **Recherche** (si tu as un outil web ou navigateur) : Godly, Mobbin, Dribbble, Behance, Awwwards, Land-book, Savee, SiteInspire, et les sites des produits cités dans le brief. Cherche des références **ciblées sur un problème précis** (ex : "tableau de bord dense mais calme", "onboarding en 3 étapes") plutôt que "beau SaaS".

## Étapes
1. Lis `design/brief.md` et `vision.md` pour savoir ce qu'on cherche.
2. Pour chaque référence qui n'est pas déjà importée, utilise `getdesign import` ; à défaut, ajoute une entrée dans `design/moodboard/refs.json` (`id`, `title`, `url`, `source`, `image` si capture dans `moodboard/images/`, `tags`, `note`, `keep`, `avoid`). Si tu télécharges une image, enregistre-la dans `moodboard/images/` uniquement si la licence ou l'usage interne le permet ; sinon garde le lien.
3. Regarde réellement chaque image (lis le fichier). Si l'image ne montre pas l'interface attendue (page d'accueil marketing, annonce, bannière cookies, écran de connexion), retire la référence avec `getdesign refs remove <id>` et cherche une page plus précise ou une galerie (Dribbble, Mobbin…). Puis remplis avec `getdesign refs set` :
   - `--kind` (screen, motion, type…), `--screen` (l'écran du parcours qu'elle montre), `--product` (l'app d'origine), `--verdict keep|avoid`.
   - `--pattern` : ce qu'on prend, au format quoi + mesures → pourquoi ça marche → comment le transposer ("titres serif 40 px sur fond crème, corps sans 15 px → contraste d'échelle qui donne le calme → titre de sourate").
   - `--avoid` : ce qui ne colle pas à notre vision.
4. Écris la synthèse dans `design/moodboard/analysis.md`, **par écran** (2 ou 3 façons de résoudre chaque écran, pas une seule moyenne), puis :
   - Patterns récurrents (layout, densité, grille).
   - Palette observée (pars du champ `colors` de chaque référence : valeurs hex mesurées, part de surface, `accent`) et rôle de chaque couleur.
   - Typographie (familles ou équivalents Google Fonts, échelle, graisse).
   - Formes, rayons, ombres, iconographie, mouvement.
   - Ton de la copy.
   - Tensions à arbitrer avec l'utilisateur.
5. Vise 12 à 30 références : au-delà, élimine les doublons. Le Studio se met à jour seul. Ne lance jamais `getdesign studio` toi-même : il occupe le terminal ; si l'utilisateur ne l'a pas ouvert, dis-lui de le lancer dans un terminal à part.
6. Lance `getdesign research` : s'il reste des problèmes, propose `/design-research`. Sinon, propose `/design-compare` sur l'écran le plus important.
