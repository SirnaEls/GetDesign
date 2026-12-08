---
name: design-moodboard
description: Construit et analyse le moodboard du projet (références visuelles, liens, captures) dans design/moodboard. À utiliser quand l'utilisateur partage des références, demande de l'inspiration, ou avant de définir une direction artistique.
---

# Moodboard et analyse de références

## Sources
- **Import manuel (prioritaire)** : captures et liens que l'utilisateur dépose dans le Studio (glisser-déposer) ou dans le chat. Pinterest, Instagram et X n'ont pas d'API ouverte : on passe par des captures ou des liens collés.
- **Recherche** (si tu as un outil web ou navigateur) : Godly, Mobbin, Dribbble, Behance, Awwwards, Land-book, Savee, SiteInspire, et les sites des produits cités dans le brief. Cherche des références **ciblées sur un problème précis** (ex : "tableau de bord dense mais calme", "onboarding en 3 étapes") plutôt que "beau SaaS".

## Étapes
1. Lis `design/brief.md` et `vision.md` pour savoir ce qu'on cherche.
2. Pour chaque référence, ajoute une entrée dans `design/moodboard/refs.json` (`id`, `title`, `url`, `source`, `image` si capture dans `moodboard/images/`, `tags`, `note`, `keep`, `avoid`). Si tu télécharges une image, enregistre-la dans `moodboard/images/` uniquement si la licence ou l'usage interne le permet ; sinon garde le lien.
3. Regarde réellement chaque image (lis le fichier). Remplis :
   - `keep` : ce qu'on prend, de façon précise et réutilisable ("titres serif très grands sur fond crème, corps en sans 15px", "tableau sans bordures verticales, lignes 44px").
   - `avoid` : ce qui ne colle pas à notre vision.
4. Écris la synthèse dans `design/moodboard/analysis.md` :
   - Patterns récurrents (layout, densité, grille).
   - Palette observée (valeurs hex approximatives et rôle).
   - Typographie (familles ou équivalents Google Fonts, échelle, graisse).
   - Formes, rayons, ombres, iconographie, mouvement.
   - Ton de la copy.
   - Tensions à arbitrer avec l'utilisateur.
5. Vise 12 à 30 références : au-delà, élimine les doublons. Le Studio se met à jour seul.
6. Propose la suite : `/design-direction`.
