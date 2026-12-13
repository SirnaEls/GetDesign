#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { init } from '../lib/init.js';
import { startServer } from '../lib/server.js';
import { buildTokens } from '../lib/tokens.js';
import { compare, fuse, estimateCompare, estimateLine, formatUsd } from '../lib/compare.js';
import { auditResearch, addAsset, removeAsset } from '../lib/research.js';
import { listAssets } from '../lib/context.js';
import { findDesignDir, loadEnv, readConfig } from '../lib/context.js';
import { listProjects, findProject, registerProject, renameProject, forgetProject, designDirOf, expandPath, registryPath } from '../lib/projects.js';
import { importUrl, importFile, readRefs, updateRef, removeRef } from '../lib/importer.js';
import { listFamilies, readLibrary, libraryHome, saveProposal, promoteRef, useInProject, removeFromLibrary, saveFamily, findFamily } from '../lib/library.js';
import { writeTasteMd, tasteProfile } from '../lib/taste.js';
import { runBench, listBenches, vote, benchScore } from '../lib/bench.js';
import { projectSummary, adoptProposal, adoptDirection, revertDirection } from '../lib/project.js';
import { extractComponents } from '../lib/components.js';
import { scrapeToBank, readBank, bankStats, searchBank, findEntry, addItem, updateSite, removeEntry, useInProject as useBankInProject, itemText, siteText, bankHome, CIRCLES, ITEM_TYPES } from '../lib/bank.js';
import { serveMcp, installMcp } from '../lib/mcp.js';
import { searchApps, appToBank, appText } from '../lib/stores.js';
import { SKILL_SOURCES, addSkills, listInstalledSkills, MCP_CATALOG, MCP_FREE_READY, addMcp } from '../lib/catalog.js';
import { iterate } from '../lib/iterate.js';
import { runFocus, validateFocus, formatFocus } from '../lib/focus.js';
import { checkFile, formatCheck, checkCounts } from '../lib/check.js';
import { listArchetypes, findArchetype, activeArchetype, useArchetype, clearArchetype, archetypePack, PACK_BUDGET } from '../lib/archetype.js';
import { checkSignatures, addSignature, removeSignature, formatSignatures, SIGNATURE_FIELDS } from '../lib/signature.js';
import { startFinition, addCoupe, validateFinition, readJournal, formatFinition, finitionMetrics, COUPE_TYPES, MIN_COUPES } from '../lib/finition.js';
import { lintFile, formatLint } from '../lib/lint.js';
import { nextPassDir, recordPass, validateQa, readQa, formatQa, DA_GRID } from '../lib/qa.js';
import { projectStatus, formatStatus, writeNote, ensureWorkDir, currentFile } from '../lib/status.js';
import { readUx, checkUx, formatUx, addJob, addContexte, addEcran, addFlux, removeUx, saveRun } from '../lib/ux.js';
import { conceptCheck, formatConceptCheck } from '../lib/convergence.js';
import { screensOf } from '../lib/research.js';
import { propose, critiqueFile, polish, checkVersionFile } from '../lib/craft.js';
import { levelRefs } from '../lib/context.js';
import { captureVersions, findVersion, viewportFor } from '../lib/compare.js';
import { checkProvider, DEFAULT_MODELS, PROVIDERS, activeProviders, modelFor } from '../lib/models.js';

const HELP = `
getdesign : ton design system vit dans le repo, l'IA le respecte.

  getdesign init [dossier] [--mobbin]
                                  Crée /design + installe les skills Claude Code et les MCP
      --no-register               Ne pas l'ajouter aux projets du Studio (copie de test)
  getdesign studio [--port 4321]  Lance le Studio local (rafraîchi en live). Un seul Studio pour
                                  toutes tes apps : depuis le dossier d'une app, il l'enregistre et
                                  l'ouvre ; si un Studio tourne déjà, il lui confie ce projet.
  getdesign projects              Projets du Studio (chacun garde son propre dossier design/)
  getdesign projects add <dossier> [--name "QuranPWA"] [--init]
                                  Ajoute une app (--init installe design/ s'il n'existe pas)
  getdesign projects rename <id> "Nom"   ·   getdesign projects remove <id> (ne supprime rien)
  --project <id>                  Avec n'importe quelle commande : vise ce projet depuis n'importe où
                                  (ex : getdesign compare "…" --project quranpwa)
  getdesign tokens                Génère design/build (CSS vars, thème Tailwind v4, JSON)
  getdesign compare "<demande>"   Option : Gemini explore une direction ALTERNATIVE à celle de
                                  l'atelier de Claude Code sur le même écran (--screen), ou plusieurs
                                  directions qui s'écartent l'une de l'autre (--directions 3). Lecture
                                  puis rendu HTML, captures, critique face aux références. Coût estimé
                                  affiché avant. Décris l'écran et son contenu, pas le design.
      --directions 1              Nombre de directions (1 par défaut, jusqu'à 6)
      --pro render|all|off        Modèle puissant (models.geminiPro) pour les rendus, ou partout
      --yes                       Passe outre le plafond generation.maxCostUsd
      --only claude,gemini        Fournisseurs (seulement si tu as réactivé Claude ou GPT)
      --no-judge                  Pas de critique
      --no-images                 Ne pas envoyer les images du moodboard
      --no-diverge                Une seule étape, sans lectures (ancien comportement)
      --no-capture                Pas de capture PNG des propositions
      --label "Direction B"       Nom du dossier de version (sinon : début de la demande)
      --screen "Accueil"          Écran du parcours (range la comparaison avec les autres du même écran)
      --no-critic                 Pas de critique visuelle avant présentation
      --no-explore                Pas de piste d'exploration (toutes les lectures voient le goût)
                                  Lance les comparaisons l'une après l'autre (quotas API)
  getdesign estimate "<demande>"  Coût estimé d'une comparaison, sans rien lancer
      --directions 3  --pro render|all|off
  getdesign fuse [version]        Combine ce que TU as choisi (dernière comparaison par défaut)
      --keep "structure:gemini-1,palette:gemini-3,typo:gemini-3"
                                  Axe par axe ; sans --keep : les propositions marquées
                                  « Garder » dans le Studio, jamais les « Rejeter »
      --note "…"                  Consigne en plus
  getdesign iterate [version] "<retour>"
                                  Version suivante (v2, v3…) de la proposition choisie, avec ton
                                  retour ; garde tout le reste et tous les retours précédents
      --from gemini-2             Version de départ (défaut : dernière itération, sinon le choix final)
      --file v.html --by claude   Enregistre une itération écrite par Claude Code (sans appel API) ;
                                  exige un focus rempli (getdesign focus), sauf --sans-recherche "raison"
  getdesign propose "<demande>" --file a.html [--file b.html]
                                  Enregistre des rendus écrits par Claude Code comme une version
                                  du Studio (sans appel API), capturés avec leurs animations
      --screen accueil  --by claude  --reading lecture.json  --label "…"
      --covers "Accueil,Lecteur"  Écrans du parcours que le prototype contient (sinon lus dans le HTML :
                                  data-screen, id). Les fichiers voisins chargés (data/, images, sons)
                                  sont copiés avec le rendu ; un fichier de /tmp est gardé dans design/work/.
  getdesign check [version|fichier.html] [fichier]
                                  Contrôle automatique dans Chrome : garde-fou (erreurs JS et console,
                                  ressources en 404, page vide, texte d'erreur) puis comportement d'app :
                                  un seul écran actif, aucun texte masqué par un flottant, cibles ≥ 44 px,
                                  pas de débordement horizontal, contraste mesuré sur le rendu,
                                  prefers-reduced-motion respecté (code 1 s'il reste une erreur)
      --parcours                  Joue le prototype (onglets, boutons, écrans de parcours.md), capture
                                  chaque état et le contrôle aussi
      --desktop                   Contrôle d'un fichier à 1440 × 900 (par défaut : mobile 390 × 844)
  getdesign archetype              Archétypes (direction artistique interchangeable) et celui du projet.
                                  Le noyau (méthode) est le même pour tous ; aucun archétype par défaut.
  getdesign archetype use <id> [--no-tokens | --tokens force]
                                  Active un archétype : copie SON pack seul dans design/archetype/ (tokens
                                  visuels, image, motion, interdits, primitifs codés) et reporte ses tokens
                                  de structure (rayons, ombres, courbes, durées) ; couleurs et polices intactes
  getdesign archetype off [--no-restore]   Retire l'archétype (remet les tokens d'avant)
  getdesign pack [--json]         Ce que Claude Code et Gemini reçoivent : noyau + pack actif + signatures,
                                  avec sa taille (budget ${PACK_BUDGET} octets)
  getdesign signature [check]     Moments signature (design/signatures.json) : 1 au plus par flux clé
  getdesign signature add --flux "Reprendre l'écoute" --declencheur "…" --mecanique "…"
                       --physique "ressort raideur 260 amortissement 26, 600 ms" --reduced "fondu 150 ms"
                                  Refusé si un champ manque, si la physique est un adjectif ou ease/linear,
                                  ou si le flux a déjà son moment. Dans le HTML : data-signature="<id>" sur
                                  l'élément animé, data-signature-trigger="<id>" sur le déclencheur
                                  (getdesign check le joue en prefers-reduced-motion : rien ne doit bouger)
  getdesign signature remove <id>
  getdesign ux [check]            Travail UX (design/ux.md + ux.json) : jobs, contextes d'usage, hiérarchie des
                                  écrans, flux testables. Code 1 s'il manque de quoi dessiner pour quelqu'un
  getdesign ux job add --qui "…" --quand "…" --veux "…" --pour "…" [--priorite 1]
  getdesign ux contexte add --nom "En conduite" --mains occupees --yeux occupes [--attention partielle]
                       [--environnement nuit] [--cible-min 64] [--texte-min 22] [--actions-max 3]
                       [--sans-saisie] [--pouce] [--activer "#voiture" | "Mode voiture"]
                                  Les contraintes donnent des seuils mesurés (cibles, texte, charge, saisie)
  getdesign ux ecran add --nom "Lecteur" --voir "ce qu'on saisit en 1 s" --action "Pause"
  getdesign ux flux add --nom "…" --job <id> [--contexte <id>] --etape "Accueil > Reprendre" [--etape …]
                       --budget 2 --succes "En lecture" --critere "…" [--depart "#voiture"]
  getdesign ux jouer [fichier.html|version] [--desktop] [--json]
                                  Joue chaque flux dans Chrome : gestes contre budget, cibles, texte, charge,
                                  saisie, noms accessibles, action principale, succès atteint (aussi dans
                                  check --parcours et critique --parcours)
  getdesign ux remove job|contexte|ecran|flux <id>
  getdesign focus <fichier> "<élément>" [--selector ".ctrls"] [--clic "Al-Baqarah"]…
                                  Avant d'itérer sur un élément : patterns des meilleures apps et bibliothèques
                                  (captures du projet et de la banque à regarder), composition mesurée sur le
                                  rendu (rangée sans hiérarchie, zone morte, texte fantôme, rythme, alignements,
                                  cibles) et fiche design/work/focus/<nom>/fiche-NN.md à remplir
  getdesign focus valider <fichier>  3 captures regardées, pattern retenu, 3 à 5 améliorations dont une
                                  appliquée, fichier modifié depuis (iterate --file et qa valider l'exigent)
  getdesign qa <fichier> [--note "…"] Visual QA : rendu réel, parcours joué, captures de chaque état dans
                                  design/work/qa/<nom>/passe-NN/, mesures (collisions, placeholders IA,
                                  titres cassés, rayons, point focal, grille 4 px) + grille du DA à regarder.
                                  Chaque passe après la première dit ce qui a été vu et corrigé (--note)
  getdesign qa valider <fichier>  Refusée sous 2 passes, si la dernière a une erreur, ou si le fichier a changé
  getdesign finition start <fichier>   Ouvre la passe de finition (garde la version « avant »)
  getdesign finition coupe [fichier] --type conteneur|bordure|ombre|texte|decor|animation|autre --quoi "…" [--pourquoi "…"]
                                  Note un retrait dans le journal de coupes
  getdesign finition valider [fichier] [--no-check]
                                  Refusée sans ${MIN_COUPES} coupes vérifiées dans le code, sans les 3 cas limites
                                  (data-cas="titre-long|vide|erreur"), avec un interdit de l'archétype, ou si
                                  check relève débordement, état muet, signature qui bouge en reduced-motion
  getdesign finition [fichier]    Journal et mesures de la passe en cours
  getdesign lint [version|fichier] [fichier]
                                  Couleurs, polices, rayons, espacements hors tokens.json (avec le token le
                                  plus proche), règles CSS en double, tic des étiquettes entre crochets
  getdesign status [--note "…"]   Où en est le design : dernière étape, fichier en cours, notes du critique,
                                  contrôle, fichiers de design/work/, ce qui reste. --note : laisse une note
                                  à la session suivante.
  getdesign concept check         Le concept ressemble-t-il à un concept déjà produit sur un autre projet ?
                                  Clichés du sujet dans le concept et la palette (ex : or, vert, motifs
                                  géométriques pour une app religieuse)
  getdesign critique [version] [fichier]
                                  Juge un rendu posé à côté des références de niveau (Gemini). Refuse un
                                  rendu qui ne se charge pas proprement (getdesign check d'abord).
      --parcours                  Joue le parcours et joint chaque état capturé à la critique
      --force                     Critique même si le garde-fou échoue
      --refs                      Donne seulement les images de référence (pour Claude Code)
  getdesign polish [version] [fichier] --passes 2
                                  Passes de finition : critique avec références → itération,
                                  jusqu'à ce que le rendu tienne face aux références
  getdesign capture [version] [fichiers…] [--frames]
                                  Refait les captures (avec --frames : images pendant l'animation)
  getdesign apps search "<terme>" [--store apple|play|all] [--country fr]
                                  Cherche des apps publiées (App Store sans clé, Google Play) : note,
                                  avis, captures. La barre de niveau produit d'un projet.
  getdesign apps add <apple:id|play:id|url>… --why "…" [--use] [--screen "Lecteur"]
                                  Range ses écrans réels dans la banque (et 3 dans le moodboard)
  getdesign scrape <url>…         Ouvre la page dans Chrome headless, la parcourt et range dans la
                                  banque : captures (héros, sections, mobile), typo rendue, échelle,
                                  couleurs, rayons, espacements, transitions, animations, techniques
      --why "…"                   Ce qu'elle apporte au concept (obligatoire en pratique)
      --circle hors-categorie|produit|domaine|categorie
      --tags a,b  --mood calme,monumental  --source awwwards  --use (copie dans le moodboard)
  getdesign bank                  Banque de design partagée entre projets (~/.getdesign/bank)
  getdesign bank sites | search "<qualités>" [--type motion] | show <id>
  getdesign bank add <site> --type component|layout|motion|interaction|typo|palette|texture|imagery|navigation|principle
                       --name "…" --spec "quoi + mesures" --why "…" --transpose "…" [--shot section-03.jpg]
  getdesign bank rate <site> --score 1-5 [--verdict reject]  ·  bank reject <site>  ·  bank remove <id>
  getdesign bank use <id>… [--screen "Lecteur"]   Copie des éléments ou sites dans le moodboard
  getdesign mcp install [--mobbin] Ajoute au .mcp.json : getdesign (banque, fontes, icônes, images,
                                  couleurs), Playwright, Context7, et Mobbin si --mobbin (plan Pro)
                                  (outils bank_search, bank_get, bank_scrape, bank_add_item…)
  getdesign mcp list              Catalogue des MCP de design (gratuits d'abord) et ce qui est installé
  getdesign mcp add <id>… | --free  Ajoute des serveurs du catalogue au .mcp.json (--free : tous les
                                  gratuits qui marchent sans compte ni clé)
  getdesign skills                Catalogue des skills de design publics (Anthropic, Impeccable, Emil
                                  Kowalski, GSAP, Vercel, Refactoring UI…) et ce qui est installé
  getdesign skills add <id>… | all [--actifs]
                                  Récupère des skills depuis GitHub dans la bibliothèque du projet
                                  (.claude/skills/design-savoir-faire/externes, lus au besoin) ;
                                  --actifs : les installe comme skills Claude Code à part entière
  getdesign skills update         Met à jour les skills externes installés
  getdesign project               Vue projet : direction retenue, écrans et leur choix final,
                                  références clés, ce qu'il reste à décider
  getdesign adopt <version> <fichier> [--direction]
                                  Choix final de l'écran ; --direction reporte aussi sa palette,
                                  sa typo et ses polices dans tokens.json (annulable)
  getdesign direction revert      Remet les tokens d'avant la dernière direction
  getdesign components [<version> <fichier>] [--force]
                                  Extrait les composants de la direction retenue dans
                                  design/components/ (un appel modèle)
  getdesign taste                 Goût appris sur CE projet (design/taste.md), par famille de design.
                                  Nourri par chaque Garder / Rejeter du Studio et sa raison.
  getdesign library               Familles de design et références validées, partagées entre projets
  getdesign library family <nom> [--resume "…"]
                                  Crée ta propre famille (fichier à compléter : principes, pièges)
  getdesign library save <version> <fichier> [--family editorial] [--note "…"]
                                  Garde une proposition (capture + lecture) dans la bibliothèque
  getdesign library add <id-ref> --family brutaliste
                                  Promeut une référence du moodboard dans la bibliothèque
  getdesign library use --family editorial [--screen "Lecteur"] | <id>…
                                  Copie des références de la bibliothèque dans ce moodboard
  getdesign library remove <id>
  getdesign bench "<demande>"     Banc d'essai : getdesign contre un prompt à froid (même modèle,
                                  même brief, rien d'autre). Vote à l'aveugle dans le Studio.
      --version <id>              Réutilise une comparaison existante côté getdesign
      --only claude,gpt  --bare   --bare : le prompt à froid n'a même pas le brief
  getdesign bench vote [banc] <modèle> a|b|= [--reason "…"]
  getdesign bench score           Score cumulé du projet
  getdesign research              Audit du moodboard : écrans du parcours couverts, part de
                                  pages marketing, apps d'origine, patterns extraits,
                                  mouvement, images de contenu (code 1 s'il reste un problème)
  getdesign assets                Images de contenu réelles (photos, pochettes…) dans design/assets
  getdesign assets add <url|fichier> --role "photo récitateur : Mishary Alafasy" [--name …] [--credit …]
  getdesign assets remove <id>
  getdesign doctor                Vérifie les clés API et les modèles configurés
                                  (aucun token consommé)
      --live                      Envoie aussi une demande minuscule à chaque modèle
                                  (détecte un quota ou un crédit épuisé, coût : quelques tokens)
  getdesign import <url|fichier>… Ajoute des références au moodboard : image,
                                  titre et couleurs dominantes
      --capture / --no-capture    Forcer ou empêcher la capture d'écran de la page
                                  (par défaut : capture pour un site, image de
                                  partage pour Dribbble, Behance, Mobbin, Godly…)
      --url <lien>                Lien source d'une capture locale (Pinterest, Insta, X)
      --note "…"  --tags a,b      Note et tags de la référence
      --force                     Réimporter un lien déjà présent
  getdesign refs                  Liste les références du moodboard (id, titre, notes)
  getdesign refs set <id> --keep "…" --avoid "…" [--note "…"] [--tags a,b] [--title "…"]
                                  Remplit les notes d'une référence (début d'id accepté)
      --kind screen|flow|component|motion|type|color|imagery|brand|marketing
      --screen "Lecteur"          Écran du parcours que montre la référence
      --product "Pocket Casts"    App ou site d'origine
      --verdict keep|avoid        À suivre ou contre-exemple
      --pattern "…"               Ajoute un pattern extrait (répétable) :
                                  quoi + mesures → pourquoi ça marche → comment le transposer
                                  (import accepte aussi --kind, --screen, --product, --verdict)
  getdesign refs remove <id>…     Retire des références (et leurs images)

Le Studio occupe son terminal tant qu'il tourne : lance-le dans un terminal à part,
pas avec « ! » dans Claude Code.

Clé API (variable d'environnement ou fichier .env à la racine) :
  GEMINI_API_KEY (https://aistudio.google.com/apikey). Modèles dans design/design.config.json :
  "models": { "gemini": "gemini-4-neon", "geminiPro": "gemini-4-carbon" }, "generation": { "pro": "off" }.
  Claude et GPT sont désactivés ; pour les réactiver : "providers": ["gemini", "claude"] et leur clé.
`;

const BOOL_FLAGS = new Set(['desktop', 'parcours', 'json', 'full', 'use', 'yes', 'init', 'direction', 'capture', 'force', 'open', 'judge', 'images', 'help', 'live', 'diverge', 'critic', 'explore', 'bare', 'refs', 'frames', 'mobbin', 'free', 'actifs', 'skills', 'sans-saisie', 'pouce']);
function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--no-')) args[a.slice(5)] = false;
    else if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next && !next.startsWith('--') && !BOOL_FLAGS.has(a.slice(2))) {
        if (a === '--pattern' || a === '--file' || a === '--clic' || a === '--etape') (args[a.slice(2)] ||= []).push(next); else args[a.slice(2)] = next;
        i++;
      }
      else args[a.slice(2)] = true;
    } else args._.push(a);
  }
  return args;
}

const [cmd, ...rest] = process.argv.slice(2);
/** --directions et --pro, communs à compare et estimate. */
function costFlags() {
  const o = {};
  if (args.directions !== undefined) { const n = Number(args.directions); if (!(n >= 1 && n <= 6)) throw new Error('--directions : un nombre entre 1 et 6'); o.directions = n; }
  if (args.pro !== undefined) { const p = args.pro === true ? 'render' : String(args.pro); if (!['off', 'render', 'all'].includes(p)) throw new Error('--pro : off, render ou all'); o.pro = p; }
  return o;
}
const args = parseArgs(rest);
const str = v => typeof v === 'string' ? v : undefined;
/** Dossier design de la commande : --project <id|dossier> (depuis n'importe où), sinon le dossier courant. */
function designDir() {
  if (args.project === undefined) return findDesignDir(process.cwd());
  if (typeof args.project !== 'string') throw new Error('--project attend un nom de projet (getdesign projects) ou un dossier');
  const p = findProject(args.project);
  if (p && !p.missing) return p.design;
  if (p?.missing) throw new Error(`Le dossier du projet ${p.name} est introuvable : ${p.design}`);
  const d = designDirOf(args.project);
  if (d) return d;
  throw new Error(`Projet inconnu : ${args.project}. Liste : getdesign projects`);
}
const FLAGS = {
  init: ['force', 'register', 'mobbin', 'skills'], studio: ['port', 'open'], dev: ['port', 'open'], tokens: [], doctor: ['live'],
  compare: ['only', 'judge', 'images', 'label', 'diverge', 'capture', 'critic', 'explore', 'screen', 'directions', 'pro', 'yes'],
  estimate: ['only', 'judge', 'images', 'diverge', 'critic', 'directions', 'pro'],
  project: [], adopt: ['direction', 'screen'], direction: [], components: ['force'],
  taste: [], library: ['family', 'note', 'screen', 'resume', 'kind'], bench: ['version', 'only', 'bare', 'reason', 'capture'],
  fuse: ['keep', 'note', 'capture'],
  research: [], assets: ['role', 'name', 'credit', 'url'],
  import: ['capture', 'url', 'note', 'tags', 'force', 'kind', 'screen', 'product', 'verdict', 'pattern', 'circle', 'keep', 'avoid'],
  refs: ['keep', 'avoid', 'note', 'tags', 'title', 'url', 'kind', 'screen', 'product', 'verdict', 'pattern', 'circle'],
  ref: ['keep', 'avoid', 'note', 'tags', 'title', 'url', 'kind', 'screen', 'product', 'verdict', 'pattern', 'circle'],
  scrape: ['why', 'tags', 'mood', 'circle', 'source', 'force', 'use', 'screen'],
  apps: ['store', 'country', 'limit', 'why', 'circle', 'tags', 'mood', 'use', 'screen', 'max'],
  bank: ['type', 'circle', 'limit', 'site', 'name', 'spec', 'why', 'transpose', 'shot', 'tags', 'mood', 'screens', 'score', 'verdict', 'screen', 'full'],
  mcp: ['mobbin', 'free'], skills: ['actifs'], iterate: ['from', 'file', 'by', 'capture', 'sans-recherche'], focus: ['selector', 'clic', 'desktop', 'attente'],
  propose: ['file', 'screen', 'by', 'reading', 'label', 'capture', 'covers'], critique: ['refs', 'force', 'parcours'], polish: ['passes', 'parcours'], capture: ['frames'],
  check: ['parcours', 'json', 'app', 'desktop'], lint: ['json', 'archetype'], status: ['note', 'json'], concept: ['json'],
  archetype: ['tokens', 'restore'], archetypes: ['tokens', 'restore'], pack: ['json'],
  signature: ['id', 'flux', 'declencheur', 'mecanique', 'physique', 'reduced', 'reduced-motion'], signatures: [],
  finition: ['type', 'quoi', 'pourquoi', 'check'],
  ux: ['id', 'qui', 'quand', 'veux', 'pour', 'priorite', 'nom', 'mains', 'yeux', 'attention', 'environnement', 'cible-min', 'texte-min', 'actions-max', 'sans-saisie', 'pouce', 'theme', 'activer', 'note', 'voir', 'action', 'job', 'contexte', 'etape', 'budget', 'succes', 'critere', 'depart', 'desktop', 'json'],
  qa: ['note', 'desktop'],
};
// Une option inconnue était ignorée en silence (ex : compare --label avant qu'elle existe) : on le dit.
for (const k of Object.keys(FLAGS)) if (k !== 'init') FLAGS[k].push('project');
FLAGS.projects = ['name', 'init'];
const unknown = FLAGS[cmd] ? Object.keys(args).filter(k => k !== '_' && k !== 'help' && !FLAGS[cmd].includes(k)) : [];
if (unknown.length) {
  console.error(`✖ Option inconnue pour « ${cmd} » : ${unknown.map(k => '--' + k).join(', ')}. Options possibles : ${FLAGS[cmd].map(k => ['judge', 'images', 'open', 'diverge', 'critic', 'explore', 'register'].includes(k) ? '--no-' + k : '--' + k).join(', ') || 'aucune'}.`);
  process.exit(1);
}

try {
  // Pas de process.exit après un gros console.log : sur macOS, une sortie redirigée vers un pipe serait coupée.
  if (args.help || rest.includes('-h')) console.log(HELP);
  else switch (cmd) {
    case 'init':
      await init(resolve(args._[0] || '.'), { force: !!args.force, mobbin: !!args.mobbin, skills: args.skills !== false });
      // Le Studio connaît tout de suite ce projet (aucun fichier déplacé : juste son chemin dans ~/.getdesign).
      // --no-register : copie de test, sandbox… à ne pas montrer dans le Studio.
      if (args.register !== false) try { const { project } = registerProject(resolve(args._[0] || '.'), { touch: false }); console.log(`  Projet du Studio : ${project.name} (${project.id})`); } catch {}
      break;
    case 'studio':
    case 'dev': {
      // Depuis le dossier d'une app : ce projet est enregistré et ouvert. Ailleurs : le Studio liste tes projets.
      let dir = null;
      if (args.project) dir = designDir();
      else { try { dir = findDesignDir(process.cwd()); } catch {} }
      await startServer(dir, { port: Number(args.port) || 4321, open: args.open !== false });
      break;
    }
    case 'projects': {
      const [sub, ...more] = args._;
      if (!sub || sub === 'list') {
        const all = listProjects();
        if (!all.length) { console.log('Aucun projet enregistré. Lance « getdesign studio » depuis le dossier d\'une app, ou : getdesign projects add <dossier>'); break; }
        for (const p of all) console.log(`  ${p.id.padEnd(18)} ${p.name}${p.missing ? '  (dossier introuvable)' : ''}\n  ${''.padEnd(18)} ${p.root}`);
        console.log(`\n  Registre : ${registryPath()}`);
      } else if (sub === 'add') {
        if (!more[0]) throw new Error('Indique le dossier de l\'app : getdesign projects add ~/mon-app');
        const target = expandPath(more[0]);
        if (!designDirOf(target)) {
          if (!args.init) throw new Error(`Pas de dossier design/ dans ${target}. Ajoute --init pour l'installer, ou lance : getdesign init ${more[0]}`);
          await init(target);
        }
        const { project, created } = registerProject(target, { name: str(args.name) });
        console.log(`${created ? '✓ Projet ajouté' : '• Déjà enregistré'} : ${project.name} (${project.id})\n  ${project.root}`);
      } else if (sub === 'rename') {
        const p = findProject(more[0]);
        if (!p || !more[1]) throw new Error('Usage : getdesign projects rename <id> "Nouveau nom"');
        console.log('✓ ' + renameProject(p.id, more.slice(1).join(' ')).name);
      } else if (sub === 'remove') {
        const p = findProject(more[0]);
        if (!p) throw new Error(`Projet inconnu : ${more[0]}`);
        forgetProject(p.id);
        console.log(`✓ ${p.name} retiré du Studio. Son dossier design/ n'est pas touché : ${p.design}`);
      } else throw new Error(`Sous-commande inconnue : projects ${sub} (list, add, rename, remove)`);
      break;
    }
    case 'tokens': {
      const dir = designDir();
      const out = await buildTokens(dir);
      console.log('Tokens générés :\n  ' + out.join('\n  '));
      break;
    }
    case 'compare': {
      const dir = designDir();
      const task = args._.join(' ').trim();
      if (!task) throw new Error('Donne une demande, ex : getdesign compare "Hero de la landing page"');
      const only = typeof args.only === 'string' ? args.only.split(',').map(s => s.trim()) : undefined;
      if (/#[0-9a-f]{6}\b/i.test(task) && /strict|impos|exact/i.test(task)) console.log('⚠ Ta demande impose déjà des couleurs exactes : les directions vont converger. Décris l\'écran et son contenu ; mets les choix de design dans tokens.json ou rules.md.');
      const res = await compare(dir, task, {
        only, ...costFlags(), force: !!args.yes, judge: args.judge !== false, images: args.images !== false, label: str(args.label), screen: str(args.screen),
        diverge: args.diverge !== false, capture: args.capture !== false,
        ...(args.critic === false ? { critic: false } : {}), ...(args.explore === false ? { explore: false } : {}),
        log: m => console.log(m),
      });
      console.log(`\nVersions écrites dans ${res.dir}`);
      break;
    }
    case 'estimate': {
      const dir = designDir();
      const only = typeof args.only === 'string' ? args.only.split(',').map(s => s.trim()) : undefined;
      const e = estimateCompare(dir, args._.join(' ').trim(), { only, ...costFlags(), judge: args.judge !== false, images: args.images !== false, diverge: args.diverge !== false, ...(args.critic === false ? { critic: false } : {}) });
      console.log(estimateLine(e));
      const rows = new Map();
      for (const l of e.lines) { const k = `${l.label}${l.optional ? ' (si besoin)' : ''} · ${l.model}`; const r = rows.get(k) || { n: 0, usd: 0 }; r.n += l.n; r.usd += l.usd || 0; rows.set(k, r); }
      for (const [k, r] of rows) console.log(`  ${String(r.n).padStart(2)} × ${k.padEnd(62)} ${formatUsd(r.usd)}`);
      console.log(`\n${e.images} image(s) du moodboard jointe(s). Précision ±40 % (la réflexion du modèle varie). Prix : design.config.json → "pricing" pour les corriger.`);
      if (e.missingKeys.length) console.log(`⚠ Clé absente : ${e.missingKeys.join(', ')}`);
      if (e.maxCostUsd && e.max > e.maxCostUsd) console.log(`⚠ Au-dessus de ton plafond (${formatUsd(e.maxCostUsd)}) : compare demandera --yes.`);
      break;
    }
    case 'fuse': {
      const dir = designDir();
      const res = await fuse(dir, args._[0] || 'latest', { keep: str(args.keep) || '', note: str(args.note) || '', capture: args.capture !== false, log: m => console.log(m) });
      console.log(`\nFusion écrite : ${join(res.dir, res.file)}`);
      break;
    }
    case 'project': {
      const dir = designDir();
      const p = projectSummary(dir);
      console.log(`${p.name}\n${p.vision ? p.vision + '\n' : ''}`);
      console.log(p.direction ? `Direction : ${p.direction.nom || p.direction.file}${p.direction.familleNom ? ` (${p.direction.familleNom})` : ''} · écran ${p.direction.screen} · ${p.direction.version}` : `Direction : aucune${p.tokensDefault ? ' (tokens par défaut)' : ''}`);
      console.log(`Polices : ${Object.entries(p.fonts).map(([k, f]) => `${k} ${f}`).join(' · ')}\n\nÉcrans :`);
      for (const s of p.screens) console.log(`  ${s.status === 'choisi' ? '✓' : s.status === 'en cours' ? '…' : '○'} ${s.screen}${s.final ? ` → ${s.final.file} (${s.final.version})${s.final.reason ? ` : ${s.final.reason}` : ''}` : ` · ${s.status}`}`);
      if (p.todo.length) console.log(`\nReste à décider :\n${p.todo.map(t => `  - ${t}`).join('\n')}`);
      break;
    }
    case 'adopt': {
      const dir = designDir();
      const [v, file] = args._;
      if (!v || !file) throw new Error('Usage : getdesign adopt <version> <fichier> [--direction]');
      const { findVersion } = await import('../lib/compare.js');
      const id = findVersion(dir, v), f = file.endsWith('.html') ? file : `${file}.html`;
      adoptProposal(dir, id, f, { screen: str(args.screen) });
      console.log(`✓ Choix final : ${id}/${f}`);
      if (args.direction) { const d = await adoptDirection(dir, id, f); console.log(`✓ Direction du projet : ${d.changed.length} token(s) modifié(s), ${d.added.length} ajouté(s)${d.fonts.length ? `, polices ${d.fonts.join(', ')}` : ''}. Annuler : getdesign direction revert`); }
      break;
    }
    case 'direction': {
      const dir = designDir();
      if (args._[0] !== 'revert') throw new Error('Usage : getdesign direction revert');
      const d = await revertDirection(dir);
      console.log(`✓ Tokens d'avant ${d.version}/${d.file} restaurés`);
      break;
    }
    case 'components': {
      const dir = designDir();
      const [v, file] = args._;
      const r = await extractComponents(dir, { version: v, file: file && (file.endsWith('.html') ? file : `${file}.html`), force: !!args.force, log: m => console.log(m) });
      console.log(r.written.map(n => `  design/components/${n}.html`).join('\n'));
      break;
    }
    case 'taste': {
      const dir = designDir();
      const md = writeTasteMd(dir);
      console.log(md);
      console.log(`(${tasteProfile(dir).count} verdict(s) · design/taste.md · propre à ce projet)`);
      break;
    }
    case 'library':
    case 'lib': {
      const [action, ...more] = args._;
      if (!action || action === 'list' || action === 'ls') {
        const refs = readLibrary().refs || [];
        console.log(`Bibliothèque : ${libraryHome()}\n`);
        for (const f of listFamilies()) {
          const rs = refs.filter(r => r.family === f.id);
          console.log(`${f.id.padEnd(16)} ${f.name}${f.custom ? ' (à toi)' : ''} · ${rs.length} réf.\n${' '.repeat(17)}${f.resume}`);
          for (const r of rs) console.log(`${' '.repeat(17)}- ${r.id}  ${r.title || ''}${r.from?.project ? `  (${r.from.project})` : ''}`);
        }
      } else if (action === 'family') {
        const name = more.join(' ').trim();
        if (!name) throw new Error('Usage : getdesign library family <nom> [--resume "…"]');
        const existing = findFamily(name);
        const r = saveFamily({ id: existing?.id, name: existing?.name || name, resume: str(args.resume) || existing?.resume || '', body: existing?.body || '## Principes\n- \n\n## Signatures possibles\n- \n\n## Pièges\n- ' });
        console.log(`✓ Famille « ${r.id} » : complète ${r.path}`);
      } else if (action === 'save') {
        const dir = designDir();
        if (more.length < 2) throw new Error('Usage : getdesign library save <version> <fichier> [--family …]');
        const { findVersion } = await import('../lib/compare.js');
        const r = saveProposal(dir, findVersion(dir, more[0]), more[1], { family: str(args.family), note: str(args.note), screen: str(args.screen) });
        console.log(`✓ ${r.id} ajoutée à la famille ${r.family}`);
      } else if (action === 'add') {
        const dir = designDir();
        if (!more[0] || !str(args.family)) throw new Error('Usage : getdesign library add <id-ref> --family <famille>');
        const r = promoteRef(dir, more[0], { family: str(args.family), kind: str(args.kind) });
        console.log(`✓ ${r.id} ajoutée à la famille ${r.family}`);
      } else if (action === 'use') {
        const dir = designDir();
        const added = useInProject(dir, { ids: more, family: str(args.family), screen: str(args.screen) });
        console.log(added.length ? `✓ ${added.length} référence(s) copiée(s) dans le moodboard` : 'Rien de nouveau à copier.');
      } else if (['remove', 'rm'].includes(action)) {
        const r = removeFromLibrary(more[0] || '');
        console.log(`✓ retirée : ${r.id}  ${r.title || ''}`);
      } else throw new Error(`Action inconnue : ${action}`);
      break;
    }
    case 'bench': {
      const dir = designDir();
      const [action, ...more] = args._;
      if (action === 'score') {
        const s = benchScore(dir);
        console.log(s.total ? `getdesign gagne ${s.getdesign}/${s.total} (${s.tauxGetdesign} %) · à froid ${s.froid} · égalité ${s.egal}` : 'Aucun vote pour l\'instant.');
        for (const [p, m] of Object.entries(s.parModele)) console.log(`  ${PROVIDERS[p]?.label || p} : getdesign ${m.getdesign} · à froid ${m.froid} · égalité ${m.egal}`);
      } else if (action === 'vote') {
        const [a1, a2, a3] = more;
        const [ref, provider, choice] = a3 ? [a1, a2, a3] : ['latest', a1, a2];
        const r = vote(dir, ref, provider, choice, str(args.reason));
        console.log(`✓ ${r.winner === 'egal' ? 'Égalité' : `Gagnant : ${r.winner === 'getdesign' ? 'getdesign' : 'prompt à froid'}`} (A = ${r.reveal.a}, B = ${r.reveal.b}) · score : ${r.score.getdesign}/${r.score.total}`);
      } else if (action === 'list' || action === 'ls') {
        for (const b of listBenches(dir)) console.log(`${b.id}  ${b.pairs.filter(p => p.vote).length}/${b.pairs.length} votée(s)  ${b.task}`);
      } else {
        const only = typeof args.only === 'string' ? args.only.split(',').map(s => s.trim()) : undefined;
        const r = await runBench(dir, args._.join(' ').trim(), { only, version: str(args.version), bare: !!args.bare, capture: args.capture !== false, log: m => console.log(m) });
        console.log(`\nBanc écrit dans ${r.dir}`);
      }
      break;
    }
    case 'scrape': {
      if (!args._.length) throw new Error('Usage : getdesign scrape <url>… --why "ce qu\'elle apporte au concept" [--circle hors-categorie] [--tags a,b] [--mood calme,monumental] [--source awwwards] [--use]');
      let failed = 0;
      for (const url of args._) {
        try {
          const { site, cached } = await scrapeToBank(url, { why: str(args.why), tags: str(args.tags), mood: str(args.mood), circle: str(args.circle), source: str(args.source), force: !!args.force, log: m => console.log(m) });
          console.log(`${cached ? '•' : '✓'} ${siteText(site, { full: !cached })}`);
          if (args.use) { const dir = designDir(); const r = useBankInProject(dir, [site.id], { screen: str(args.screen) }); if (r.length) console.log(`  → copiée dans le moodboard : ${r[0].id}`); }
        } catch (e) { failed++; console.error(`✖ ${url}\n    ${e.message}`); }
      }
      if (failed) process.exitCode = 1;
      break;
    }
    case 'apps':
    case 'app': {
      const [action, ...more] = args._;
      if (action === 'search' || action === 'find') {
        if (!more.length) throw new Error('Usage : getdesign apps search "<terme>" [--store apple|play|all] [--country fr] [--limit 8]');
        const r = await searchApps(more.join(' '), { store: str(args.store) || 'apple', country: str(args.country) || 'fr', limit: Number(args.limit) || 8 });
        if (!r.length) console.log('Aucune app trouvée.');
        for (const a of r) console.log(appText(a) + '\n');
        if (r.length) console.log('Garde les meilleures (note, avis, et surtout la qualité des écrans) : getdesign apps add apple:<id> --why "ce qu\'elle fait mieux que les autres" --use');
      } else if (action === 'add') {
        if (!more.length) throw new Error('Usage : getdesign apps add <apple:id|play:id|url>… --why "…" [--circle produit] [--use] [--screen "Lecteur"]');
        let failed = 0;
        for (const ref of more) {
          try {
            const site = await appToBank(ref, { why: str(args.why) || '', circle: str(args.circle) || 'produit', tags: str(args.tags), mood: str(args.mood), max: Number(args.max) || 8, country: str(args.country) || 'fr', log: m => console.log(m) });
            console.log(`✓ ${siteText(site)}`);
            if (args.use) { const dir = designDir(); const added = []; for (const s of site.shots.slice(0, 3)) added.push(...useBankInProject(dir, [site.id], { screen: str(args.screen), shot: s.file }));
              if (added.length) console.log(`  → ${added.length} écran(s) copié(s) dans le moodboard : ${added.map(x => x.id).join(', ')}`); }
          } catch (e) { failed++; console.error(`✖ ${ref}\n    ${e.message}`); }
        }
        if (failed) process.exitCode = 1;
      } else throw new Error('Usage : getdesign apps search "<terme>" | getdesign apps add <apple:id|play:id|url> --why "…" [--use]');
      break;
    }
    case 'bank': {
      const [action, ...more] = args._;
      if (!action || action === 'stats') {
        const st = bankStats();
        console.log(`Banque : ${st.home}\n${st.sites} sites (${st.kept} gardés) · ${st.items} éléments`);
        if (st.items) console.log(`Éléments : ${Object.entries(st.byType).map(([k, n]) => `${k} ${n}`).join(', ')}`);
        if (st.sites) console.log(`Cercles : ${Object.entries(st.byCircle).map(([k, n]) => `${k} ${n}`).join(', ')}`);
        if (!st.sites) console.log('Vide pour l\'instant : /design-research la remplit (getdesign scrape <url> --why "…").');
      } else if (action === 'sites' || action === 'ls' || action === 'list') {
        const d = readBank();
        for (const s of d.sites.filter(x => !args.circle || x.circle === args.circle)) console.log(siteText(s) + '\n');
        if (!d.sites.length) console.log('Aucun site.');
      } else if (action === 'search' || action === 'find') {
        const r = searchBank(more.join(' '), { type: str(args.type), circle: str(args.circle), limit: Number(args.limit) || 12 });
        if (!r.length) console.log('Rien trouvé.');
        for (const x of r) console.log((x.kind === 'item' ? itemText(x.entry, x.site) : siteText(x.entry)) + '\n');
      } else if (action === 'show') {
        const { kind, entry } = findEntry(more[0] || '');
        console.log(kind === 'item' ? itemText(entry) : siteText(entry, { full: true }));
      } else if (action === 'add') {
        const { item, warnings } = addItem({ site: str(args.site) || more[0], type: str(args.type), name: str(args.name), spec: str(args.spec), why: str(args.why) || '', transpose: str(args.transpose) || '', shot: str(args.shot), tags: str(args.tags), mood: str(args.mood), screens: str(args.screens), score: args.score });
        console.log(`✓ ${itemText(item)}`);
        for (const w of warnings) console.log(`  ⚠ ${w}`);
      } else if (action === 'rate' || action === 'set') {
        if (!more[0]) throw new Error('Usage : getdesign bank rate <site> [--score 1-5] [--verdict keep|reject] [--why …] [--tags …] [--mood …] [--circle …]');
        const s = updateSite(more[0], { score: args.score, verdict: str(args.verdict), why: str(args.why), tags: str(args.tags), mood: str(args.mood), circle: str(args.circle) });
        console.log(`✓ ${siteText(s)}`);
      } else if (action === 'reject') {
        for (const id of more) { const s = updateSite(id, { verdict: 'reject' }); console.log(`✓ rejeté : ${s.id} (ne sera plus proposé ni rescrapé)`); }
      } else if (action === 'use') {
        const dir = designDir();
        if (!more.length) throw new Error('Usage : getdesign bank use <id>… [--screen "Lecteur"]');
        const r = useBankInProject(dir, more, { screen: str(args.screen) });
        console.log(r.length ? `✓ ${r.length} référence(s) copiée(s) dans le moodboard : ${r.map(x => x.id).join(', ')}` : 'Déjà dans le moodboard.');
      } else if (['remove', 'rm'].includes(action)) {
        for (const id of more) { const r = removeEntry(id); console.log(`✓ retiré : ${r.entry.id}`); }
      } else throw new Error(`Action inconnue : ${action}. Voir getdesign --help (bank).`);
      break;
    }
    case 'skills': {
      const root = join(designDir(), '..');
      const [action = 'list', ...ids] = args._;
      if (action === 'list') {
        const inst = listInstalledSkills(root);
        console.log('Skills de design publics (gratuits, licences MIT ou Apache 2.0) :\n');
        for (const s of SKILL_SOURCES) {
          const n = inst.filter(x => x.source === s.id).length;
          console.log(`${n ? '✓' : '○'} ${s.id.padEnd(20)} ${s.repo}  [${s.domaine}]${n ? `  ${n} installé(s)` : ''}\n    ${s.what}`);
        }
        console.log(`\nTout récupérer : getdesign skills add all  ·  une source : getdesign skills add emil gsap`);
      } else if (action === 'add' || action === 'update') {
        const list = action === 'update' ? [...new Set(listInstalledSkills(root).map(x => x.source))] : ids;
        if (!list.length) throw new Error(action === 'update' ? 'Aucun skill externe installé. getdesign skills add all' : 'Usage : getdesign skills add <id>… | all  (liste : getdesign skills)');
        const r = addSkills(root, list, { active: !!args.actifs, update: true, log: m => console.log(m) });
        console.log(`\n✓ ${r.installed.length} skill(s) dans ${relative(process.cwd(), r.dir) || r.dir}${r.skipped.length ? `\n  Ignorés : ${r.skipped.map(x => `${x.name} (${x.why})`).join(', ')}` : ''}${r.failed.length ? `\n  ✗ Échecs : ${r.failed.map(x => x.id).join(', ')}` : ''}`);
        console.log(args.actifs ? '  Actifs : Claude Code les déclenche selon leur description.' : '  Bibliothèque : design-savoir-faire les lit au besoin (externes/INDEX.md).');
      } else throw new Error(`Action inconnue : ${action}. getdesign skills | skills add <id>… | skills update`);
      break;
    }
    case 'mcp': {
      if (args._[0] === 'list') {
        const p = join(designDir(), '..', '.mcp.json');
        const cur = existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')).mcpServers || {}) : {};
        const SET = { aucune: 'prêt', cle: 'clé requise', compte: 'compte requis', app: 'app lancée requise' };
        for (const [id, m] of Object.entries(MCP_CATALOG).sort(([, a], [, b]) => (b.free - a.free))) console.log(`${cur[id] ? '✓' : '○'} ${id.padEnd(16)} ${m.free ? 'gratuit' : 'payant '} · ${SET[m.setup]}\n    ${m.what}`);
        console.log(`\nAjouter : getdesign mcp add <id>…  ·  tous les gratuits prêts : getdesign mcp add --free`);
        break;
      }
      if (args._[0] === 'add') {
        const ids = args.free ? MCP_FREE_READY : args._.slice(1);
        if (!ids.length) throw new Error('Usage : getdesign mcp add <id>… | --free  (liste : getdesign mcp list)');
        const r = addMcp(join(designDir(), '..'), ids);
        console.log(r.added.length ? `✓ Ajoutés à ${r.path} : ${r.added.join(', ')}` : 'Déjà présents.');
        for (const id of r.added) { const m = MCP_CATALOG[id]; if (m.setup !== 'aucune') console.log(`  ${id} : ${m.what}`); }
        console.log('  Redémarre Claude Code dans le projet, puis /mcp pour les voir (et se connecter si besoin).');
        break;
      }
      if (args._[0] === 'install') {
        const dir = designDir();
        const r = installMcp(join(dir, '..'), { mobbin: !!args.mobbin });
        console.log(`✓ ${r.updated ? 'Mis à jour' : 'Ajouté'} : ${r.path}${r.added.length ? `\n  Serveurs ajoutés : ${r.added.join(', ')}` : ''}\n  Redémarre Claude Code dans ce projet : les outils getdesign (bank_search, fonts_search, icons_search, images_search, color_check…) apparaissent avec /mcp.${r.added.includes('mobbin') ? '\n  Mobbin : plan Pro requis ; connecte-toi dans Claude Code avec /mcp.' : ''}`);
        break;
      }
      await serveMcp();
      break;
    }
    case 'iterate': {
      const dir = designDir();
      // getdesign iterate [version] "retour" : le dernier argument est le retour, l'éventuel premier la version.
      const [first, ...others] = args._;
      const [ref, feedback] = others.length ? [first, others.join(' ')] : ['latest', first || ''];
      const r = await iterate(dir, ref, { from: str(args.from), feedback, file: str([].concat(args.file || []).at(-1)), by: str(args.by), capture: args.capture !== false, sansRecherche: args['sans-recherche'], log: m => console.log(m) });
      console.log(`\n${r.file} (depuis ${r.from}) dans ${r.dir}\nDonne ton retour sur v${r.n} dans le Studio (onglet Versions) ou ici : getdesign iterate "…"`);
      break;
    }
    case 'propose': {
      const dir = designDir();
      const r = await propose(dir, args._.join(' '), { files: [].concat(args.file || []).filter(f => typeof f === 'string'), screen: str(args.screen), by: str(args.by) || 'claude', reading: str(args.reading), label: str(args.label), covers: str(args.covers), capture: args.capture !== false, log: m => console.log(m) });
      console.log(`\nOuvre le Studio (onglet Versions) : ${r.id}\nFinition : getdesign polish ${r.id} --passes 2 (Gemini) ou skill design-craft (Claude Code)`);
      break;
    }
    case 'check': {
      const dir = designDir();
      const [a, b] = args._;
      const isFile = a && /\.html?$/i.test(a) && existsSync(resolve(a));
      const r = isFile
        ? await checkFile(a, { design: dir, walk: !!args.parcours, app: args.app !== false, screens: screensOf(dir), shotsDir: args.parcours ? join(ensureWorkDir(dir), 'check', a.split(/[\/\\]/).pop().replace(/\.html?$/i, '')) : undefined, viewport: args.desktop ? { width: 1440, height: 900 } : readConfig(dir).generation?.viewport?.width ? viewportFor('', readConfig(dir)) : { width: 390, height: 844 }, log: m => console.log(m) })
        : await checkVersionFile(dir, a || 'latest', b, { walk: !!args.parcours, app: args.app !== false, log: m => console.log(m) });
      if (r.info?.ux) saveRun(dir, isFile ? relative(dir, resolve(a)) : `versions/${r.id}/${r.file}`, r.info.ux);
      if (args.json) console.log(JSON.stringify({ ok: r.ok, counts: checkCounts(r), problems: r.problems, states: r.states?.map(s => ({ label: s.label, file: s.file })) }, null, 2));
      else console.log(formatCheck(r, { title: isFile ? `Contrôle de ${a}` : `Contrôle de ${r.file} (${r.id})` }));
      if (args.parcours && !args.json && r.states?.length > 1) console.log(`Captures des états : ${isFile ? 'design/work/check/' : `design/versions/${r.id}/check-${r.key}/`}`);
      const n = checkCounts(r);
      if (n.bloquant || n.erreur) process.exitCode = 1;
      break;
    }
    case 'archetype':
    case 'archetypes': {
      const dir = designDir();
      const [sub, id] = args._;
      if (sub === 'use') {
        if (!id) throw new Error('getdesign archetype use <id>');
        const r = useArchetype(dir, id, { tokens: args.tokens !== false, force: args.tokens === 'force' });
        await buildTokens(dir);
        const pk = archetypePack(dir);
        console.log(`✓ Archétype actif : ${r.archetype.name} (${r.archetype.id})\n  Pack copié dans design/archetype/ (seul celui-ci est servi : ${pk.bytes} octets sur ${pk.budget})`);
        if (r.tokensKept.length) console.log(`  Tokens du projet gardés (sa direction prime ; --tokens force pour prendre ceux de l'archétype) :\n${r.tokensKept.map(t => `    - ${t}`).join('\n')}`);
        if (r.tokensChanged.length) console.log(`  Tokens de structure reportés : ${r.tokensChanged.join(', ')} (couleurs, polices et tailles intactes ; « getdesign archetype off » les remet)`);
        console.log(`  Interdits vérifiés par getdesign lint : ${(r.archetype.interdits || []).filter(x => x.regle && x.regle.type !== 'controle').map(x => x.id).join(', ')}`);
      } else if (sub === 'off' || sub === 'none') {
        const r = clearArchetype(dir, { restore: args.restore !== false });
        await buildTokens(dir);
        console.log(`✓ Aucun archétype actif${r.restored ? ' ; tokens d\'avant remis' : ''}.`);
      } else if (sub === 'show' || sub === 'pack') {
        const a = id ? findArchetype(id) : activeArchetype(dir);
        if (!a) throw new Error(id ? `Archétype inconnu : ${id}` : 'Aucun archétype actif.');
        console.log(readFileSync(join(a.dir, 'pack.md'), 'utf8'));
      } else {
        const act = activeArchetype(dir);
        console.log(`Archétype du projet : ${act ? `${act.name} (${act.id})` : 'aucun (getdesign n\'impose pas d\'esthétique)'}\n`);
        for (const a of listArchetypes()) console.log(`${act?.id === a.id ? '●' : '○'} ${a.id.padEnd(16)} ${a.name} — ${a.resume}\n${' '.repeat(19)}pour : ${a.pour || '—'}`);
        console.log('\ngetdesign archetype use <id>   ·   getdesign archetype show <id>   ·   getdesign pack');
      }
      break;
    }
    case 'pack': {
      const dir = designDir();
      const pk = archetypePack(dir);
      if (args.json) console.log(JSON.stringify({ archetype: pk.archetype?.id || null, bytes: pk.bytes, budget: pk.budget, text: pk.text }, null, 2));
      else { console.log(pk.text); console.log(`\n— ${pk.bytes} octets (budget ${pk.budget})${pk.bytes > pk.budget ? ' ⚠ au-dessus du budget : allège les primitifs ou les signatures' : ''}`); }
      if (pk.bytes > pk.budget) process.exitCode = 1;
      break;
    }
    case 'signature':
    case 'signatures': {
      const dir = designDir();
      const [sub, id] = args._;
      if (sub === 'add') {
        const sig = addSignature(dir, { id: str(args.id), flux: str(args.flux), declencheur: str(args.declencheur), mecanique: str(args.mecanique), physique: str(args.physique), reduced_motion: str(args.reduced) || str(args['reduced-motion']) });
        console.log(`✓ Moment signature « ${sig.id} » (flux ${sig.flux}).\nDans le rendu : data-signature="${sig.id}" sur l'élément animé, data-signature-trigger="${sig.id}" sur son déclencheur.`);
      } else if (sub === 'remove') {
        console.log(removeSignature(dir, id) ? `✓ Retiré : ${id}` : `Aucune signature « ${id} ».`);
      } else {
        const r = checkSignatures(dir);
        console.log(formatSignatures(r));
        if (!r.ok) process.exitCode = 1;
      }
      break;
    }
    case 'ux': {
      const dir = designDir();
      const [sub, kind, id] = args._;
      if (sub === 'job' && kind === 'add') {
        const j = addJob(dir, { id: str(args.id), qui: str(args.qui), quand: str(args.quand), veux: str(args.veux), pour: str(args.pour), priorite: str(args.priorite) });
        console.log(`✓ Job « ${j.id} »${j.priorite === 1 ? ' (prioritaire)' : ''} : quand ${j.quand}, je veux ${j.veux}, pour ${j.pour}`);
      } else if (sub === 'contexte' && kind === 'add') {
        const c = addContexte(dir, { id: str(args.id), nom: str(args.nom), mains: str(args.mains), yeux: str(args.yeux), attention: str(args.attention), environnement: str(args.environnement), activer: str(args.activer), note: str(args.note),
          ...(args['cible-min'] !== undefined ? { cibleMin: Number(args['cible-min']) } : {}), ...(args['texte-min'] !== undefined ? { texteMin: Number(args['texte-min']) } : {}), ...(args['actions-max'] !== undefined ? { actionsMax: Number(args['actions-max']) } : {}),
          ...(args['sans-saisie'] ? { saisie: false } : {}), ...(args.pouce ? { pouce: true } : {}), ...(str(args.theme) ? { theme: str(args.theme) } : {}) });
        const g = c.effectives;
        console.log(`✓ Contexte « ${c.nom} » (${c.id}) → cibles ≥ ${g.cibleMin} px${g.texteMin ? `, texte ≥ ${g.texteMin} px` : ''}${g.actionsMax ? `, ${g.actionsMax} actions max à l'écran` : ''}${g.saisie ? '' : ', aucune saisie'}${g.pouce ? ', à portée du pouce' : ''}${g.theme ? `, thème ${g.theme}` : ''}${c.activer ? `\nActivé dans le prototype par : ${c.activer}` : '\nSi le prototype a un mode dédié, dis comment l\'ouvrir : --activer "#voiture" ou --activer "Mode voiture"'}`);
      } else if (sub === 'ecran' && kind === 'add') {
        const e = addEcran(dir, { id: str(args.id), nom: str(args.nom), voir: str(args.voir), action: str(args.action) });
        console.log(`✓ Écran « ${e.nom} » : en 1 s → ${e.voir} · action principale → « ${e.action} »`);
      } else if (sub === 'flux' && kind === 'add') {
        const f = addFlux(dir, { id: str(args.id), nom: str(args.nom), job: str(args.job), contexte: str(args.contexte), depart: str(args.depart), etapes: [].concat(args.etape || []).filter(x => typeof x === 'string'), budget: str(args.budget), succes: str(args.succes), critere: str(args.critere) });
        console.log(`✓ Flux « ${f.nom} » (${f.id}) : ${f.etapes.length} étape(s), budget ${f.budget} geste(s).\nIl sera joué par getdesign ux jouer <fichier.html> et getdesign check --parcours.`);
      } else if (sub === 'remove') {
        console.log(removeUx(dir, kind, id) ? `✓ Retiré : ${kind} ${id}` : `Rien à retirer (${kind} ${id}).`);
      } else if (sub === 'jouer') {
        const ux = readUx(dir);
        if (!ux.flux.length) throw new Error('Aucun flux dans design/ux.json : /design-ux, puis getdesign ux flux add …');
        let target = kind;
        if (!target || !/\.html?$/i.test(target)) {
          const vid = findVersion(dir, target || 'latest');
          const meta = JSON.parse(readFileSync(join(dir, 'versions', vid, 'meta.json'), 'utf8'));
          target = join(dir, 'versions', vid, currentFile(meta));
        }
        const viewport = args.desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 };
        const r = await checkFile(target, { design: dir, app: false, ux, viewport, log: m => console.log(m) });
        saveRun(dir, relative(dir, resolve(target)), r.info.ux || []);
        if (args.json) console.log(JSON.stringify({ ok: !r.problems.some(x => x.level !== 'avertissement'), runs: r.info.ux, problems: r.problems }, null, 2));
        else console.log(formatCheck(r, { title: `\nFlux UX joués sur ${relative(process.cwd(), resolve(target))}` }));
        if (r.problems.some(x => x.level === 'bloquant' || x.level === 'erreur')) process.exitCode = 1;
      } else {
        const r = checkUx(dir);
        if (args.json) console.log(JSON.stringify(r, null, 2)); else console.log(formatUx(r));
        if (!r.ok) process.exitCode = 1;
      }
      break;
    }
    case 'focus': {
      const dir = designDir();
      const [a, b, ...more] = args._;
      if (a === 'valider' || a === 'show') {
        if (!b) throw new Error(`getdesign focus ${a} <fichier.html>`);
        const r = validateFocus(dir, b);
        if (r.fiche) console.log(`Fiche : ${relative(process.cwd(), r.fiche)}`);
        if (r.ok) console.log(`✓ Focus rempli : ${r.refs.length} capture(s) regardée(s), ${r.items.length} amélioration(s), dont appliquée(s) : ${r.items.filter(i => /\[appliqu/i.test(i)).length}.`);
        else { console.log('✖ Focus incomplet :'); for (const w of r.why) console.log(`  - ${w}`); process.exitCode = 1; }
        break;
      }
      if (!a || !/\.html?$/i.test(a) || !b) throw new Error('getdesign focus <fichier.html> "<élément touché>" [--selector ".zone"] [--clic "texte ou sélecteur"]… | focus valider <fichier>');
      const element = [b, ...more].join(' ');
      const viewport = args.desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 };
      console.log(`Focus sur « ${element} » : rendu réel ${viewport.width}×${viewport.height}, recherche ciblée, composition mesurée…`);
      const r = await runFocus(dir, a, element, {
        selector: str(args.selector), clicks: [].concat(args.clic || []).map(String), viewport, waitMs: Number(args.attente) || 900, log: m => console.log(m),
        bankSearch: q => searchBank(q, { limit: 6 }).map(h => h.kind === 'item' ? `${h.entry.id} · ${h.entry.name} (${h.site?.title || h.entry.site}) : ${h.entry.spec}` : `${h.entry.id} · ${h.entry.title} : ${h.entry.why || ''}`),
      });
      console.log(formatFocus(r));
      console.log(`\nFiche : ${relative(process.cwd(), r.fiche)}`);
      console.log('Maintenant : regarde la capture du rendu et au moins 3 captures de référence, remplis « Refs regardées », « Pattern retenu »,');
      console.log('« Améliorations » (3 à 5, priorisées, la première [appliquée]), applique, puis getdesign qa. Vérifie avec getdesign focus valider.');
      break;
    }
    case 'qa': {
      const dir = designDir();
      const [a, b] = args._;
      if (a === 'valider' || a === 'show') {
        if (!b) throw new Error(`getdesign qa ${a} <fichier.html>`);
        if (a === 'show') { console.log(formatQa(readQa(dir, b))); break; }
        const r = validateQa(dir, b);
        console.log(formatQa(r.journal));
        const fo = validateFocus(dir, b);
        if (fo.fiche && !fo.ok) { r.ok = false; r.why.push(...fo.why.map(w => `Focus : ${w}`)); }
        else if (fo.fiche) console.log(`Focus : ${fo.items.length} amélioration(s), ${fo.refs.length} référence(s) regardée(s).`);
        if (r.ok) console.log('✓ Visual QA validée : le rendu capturé est celui que tu livres.');
        else { console.log('✖ Visual QA refusée :'); for (const w of r.why) console.log(`  - ${w}`); process.exitCode = 1; }
        break;
      }
      if (!a || !/\.html?$/i.test(a)) throw new Error('getdesign qa <fichier.html> [--note "ce que tu as vu et corrigé"] | qa valider <fichier> | qa show <fichier>');
      const { dir: shots, n } = nextPassDir(dir, a);
      const viewport = args.desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 };
      console.log(`Passe ${n} de Visual QA : rendu réel ${viewport.width}×${viewport.height}, parcours joué, captures de chaque état…`);
      const r = await checkFile(a, { design: dir, walk: true, app: true, screens: screensOf(dir), shotsDir: shots, viewport, log: m => console.log(m) });
      const { pass } = recordPass(dir, a, r, { note: args.note || '' });
      console.log(formatCheck(r, { title: `Passe ${n}` }));
      console.log(`\nCaptures : ${relative(process.cwd(), shots)}/ (${pass.captures.length} état(s)).`);
      console.log('Regarde CHAQUE capture en directeur artistique intransigeant, à côté des références du benchmark :');
      for (const q of DA_GRID) console.log(`  · ${q}`);
      console.log('Puis corrige par soustraction et recalibrage, et relance : getdesign qa <fichier> --note "ce que tu as vu et corrigé". Valide avec getdesign qa valider <fichier>.');
      if (pass.counts.bloquant || pass.counts.erreur) process.exitCode = 1;
      break;
    }
    case 'finition': {
      const dir = designDir();
      const [sub, f] = args._;
      const fileArg = sub && !['start', 'coupe', 'valider', 'show'].includes(sub) ? sub : f;
      if (sub === 'start') {
        if (!f) throw new Error('getdesign finition start <fichier.html>');
        const j = startFinition(dir, f);
        console.log(`✓ Passe de finition ouverte sur ${relative(process.cwd(), j.file) || j.file} (copie « avant » dans design/work/finition/${j.key}/).\nMesures de départ : ${Object.entries(j.metrics).map(([k, v]) => `${k} ${v}`).join(' · ')}\n\nRetire ce qui ne justifie pas sa présence, puis pour chaque retrait :\n  getdesign finition coupe --type ${Object.keys(COUPE_TYPES).join('|')} --quoi "…" --pourquoi "…"\nEnfin : getdesign finition valider (${MIN_COUPES} coupes vérifiées au moins + data-cas="titre-long", "vide", "erreur").`);
      } else if (sub === 'coupe') {
        const j = addCoupe(dir, f, { type: str(args.type), quoi: str(args.quoi), pourquoi: str(args.pourquoi) || '' });
        console.log(`✓ Coupe notée (${j.coupes.length}) : [${args.type}] ${args.quoi}`);
      } else if (sub === 'valider') {
        const useCheck = args.check !== false;
        const r = await validateFinition(dir, f, { check: useCheck ? async file => { try { return await checkFile(file, { design: dir, app: true, screens: screensOf(dir) }); } catch (e) { console.log(`· Contrôle navigateur impossible : ${e.message}`); return null; } } : null });
        console.log(formatFinition(r, readJournal(dir, f)));
        if (!r.ok) process.exitCode = 1;
      } else {
        const j = readJournal(dir, fileArg);
        if (!j) { console.log('Aucune passe de finition ouverte. getdesign finition start <fichier.html>'); break; }
        const m = finitionMetrics(readFileSync(j.file, 'utf8'));
        console.log(`Passe de finition : ${relative(process.cwd(), j.file)}\nOuverte le ${j.startedAt}${j.valide ? ` · validée le ${j.valide.at}` : ' · pas encore validée'}\nMesures actuelles : ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(' · ')}\n${j.coupes.length} coupe(s) :\n${j.coupes.map(c => `  [${c.type}] ${c.quoi}`).join('\n')}`);
      }
      break;
    }
    case 'lint': {
      const dir = designDir();
      const [a, b] = args._;
      let target;
      if (a && existsSync(resolve(a)) && !/^\d{4}-/.test(a)) target = resolve(a);
      else {
        const id = findVersion(dir, a || 'latest');
        const meta = JSON.parse(readFileSync(join(dir, 'versions', id, 'meta.json'), 'utf8'));
        const f = b ? (b.endsWith('.html') ? b : `${b}.html`) : (meta.iterations || []).at(-1)?.file || meta.adopted || `${(meta.order || [])[0]}.html`;
        target = join(dir, 'versions', id, f);
      }
      const tokens = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
      const r = lintFile(target, tokens, { fonts: readConfig(dir).fonts || [], archetype: args.archetype === false ? null : activeArchetype(dir) });
      console.log(args.json ? JSON.stringify(r, null, 2) : formatLint(r, { file: relative(process.cwd(), target) || target }));
      if (r.issues.length) process.exitCode = 1;
      break;
    }
    case 'status': {
      const dir = designDir();
      ensureWorkDir(dir);
      if (typeof args.note === 'string') { writeNote(dir, args.note); console.log('✓ Note laissée pour la session suivante.\n'); }
      const st = projectStatus(dir);
      console.log(args.json ? JSON.stringify(st, null, 2) : formatStatus(st));
      break;
    }
    case 'concept': {
      const dir = designDir();
      if ((args._[0] || 'check') !== 'check') throw new Error('Usage : getdesign concept check');
      const r = conceptCheck(dir, { name: readConfig(dir).name });
      console.log(args.json ? JSON.stringify(r, null, 2) : formatConceptCheck(r));
      if (!r.ok) process.exitCode = 1;
      break;
    }
    case 'critique': {
      const dir = designDir();
      if (args.refs) {
        const refs = levelRefs(dir);
        if (!refs.length) console.log('Aucune image de référence dans le moodboard : lance /design-research d\'abord.');
        else console.log(`Références de niveau (à regarder à côté de ta capture) :\n${refs.map(r => `- ${r.label}\n  ${r.path}`).join('\n')}`);
        break;
      }
      const [ref = 'latest', file] = args._;
      const r = await critiqueFile(dir, ref, file, { log: m => console.log(m), force: !!args.force, parcours: !!args.parcours });
      const c = r.critique;
      if ((c.ecart_avec_refs || []).length) console.log(`\nÉcarts avec les références :\n${c.ecart_avec_refs.map(x => `- ${x}`).join('\n')}`);
      if (c.correctif) console.log(`\nÀ corriger : ${c.correctif}`);
      if (c.ce_qui_est_propre) console.log(`À garder : ${c.ce_qui_est_propre}`);
      break;
    }
    case 'polish': {
      const dir = designDir();
      const [ref = 'latest', file] = args._;
      const r = await polish(dir, ref, { file, passes: args.passes, parcours: !!args.parcours, log: m => console.log(m) });
      console.log(`\n${r.history.map(h => `passe ${h.pass} · ${h.file} : banal ${h.banal}/10${h.premium !== undefined ? `, premium ${h.premium}/10` : ''}${h.refs !== undefined ? `, face aux refs ${h.refs}/10` : ''}`).join('\n')}`);
      break;
    }
    case 'capture': {
      const dir = designDir();
      const [ref = 'latest', ...files] = args._;
      const id = findVersion(dir, ref);
      const meta = JSON.parse(readFileSync(join(dir, 'versions', id, 'meta.json'), 'utf8'));
      const list = files.length ? files.map(f => f.endsWith('.html') ? f : `${f}.html`) : [...Object.keys(meta.status || {}).map(k => `${k}.html`), ...(meta.iterations || []).map(i => i.file)].filter(f => existsSync(join(dir, 'versions', id, f)));
      const done = await captureVersions(dir, id, [...new Set(list)], meta.captures?.viewport || viewportFor(meta.task || '', readConfig(dir)), m => console.log(m), { frames: !!args.frames });
      console.log(done.length ? `✓ ${done.length} capture(s) dans versions/${id}` : '⚠ Aucune capture (Chrome introuvable ?)');
      break;
    }
    case 'research': {
      const dir = designDir();
      if (args._[0] && args._[0] !== 'audit') throw new Error('Usage : getdesign research (ou getdesign research audit)');
      const a = auditResearch(dir);
      console.log(`Moodboard : ${a.total} références, ${a.keep} retenues, ${a.products.length} apps d'origine, ${a.assets} image(s) de contenu.`);
      console.log(`Types : ${Object.entries(a.byKind).map(([k, n]) => `${k === '?' ? 'non typé' : k} ${n}`).join(', ') || '—'}`);
      if (a.screens.length) console.log(`Écrans : ${a.screens.map(s => `${s.name} ${s.refs}`).join(' · ')}`);
      console.log(`Concept : ${a.concept ? 'rempli' : 'à faire (/design-concept)'} · Cercles : ${Object.entries(a.byCircle || {}).map(([k, n]) => `${k} ${n}`).join(', ') || 'non renseignés'}`);
      { const st = bankStats(); console.log(`Banque partagée : ${st.sites} sites, ${st.items} éléments (getdesign bank search "…")`); }
      if (a.issues.length) console.log('\nÀ corriger :\n' + a.issues.map(x => `  ✖ ${x}`).join('\n'));
      if (a.tips.length) console.log('\nConseils :\n' + a.tips.map(x => `  • ${x}`).join('\n'));
      console.log(a.ok ? '\n✓ Recherche suffisante pour générer.' : '\nRecherche encore trop mince : les propositions seront génériques.');
      if (!a.ok) process.exitCode = 1;
      break;
    }
    case 'assets': {
      const dir = designDir();
      const [action, ...items] = args._;
      if (!action || action === 'list' || action === 'ls') {
        const list = listAssets(dir);
        if (!list.length) console.log('Aucune image de contenu. Ajoute-en : getdesign assets add <url|fichier> --role "…"');
        for (const a of list) console.log(`${a.id}  /design/assets/${a.file}  ${a.role}${a.credit ? `  (© ${a.credit})` : ''}`);
      } else if (action === 'add') {
        if (!items.length) throw new Error('Usage : getdesign assets add <url|fichier> --role "photo récitateur : …"');
        for (const it of items) {
          const a = await addAsset(dir, it, { role: str(args.role), name: items.length === 1 ? str(args.name) : undefined, credit: str(args.credit), url: str(args.url) });
          console.log(`✓ /design/assets/${a.file}  ${a.role}`);
        }
      } else if (['remove', 'rm'].includes(action)) {
        for (const it of items) { const a = removeAsset(dir, it); console.log(`✓ retiré : ${a.file}`); }
      } else throw new Error(`Action inconnue : ${action}. Utilise getdesign assets, assets add ou assets remove.`);
      break;
    }
    case 'doctor': {
      const dir = designDir();
      loadEnv(dir);
      const config = readConfig(dir);
      const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
      const active = activeProviders(config);
      console.log(`Vérification des clés et des modèles (design.config.json → models)${args.live ? ', avec une demande minuscule à chacun' : ''}…\n`);
      // Seuls les fournisseurs actifs (Gemini par défaut) : une clé Claude ou GPT absente n'est pas un problème.
      const checks = active.flatMap(p => p === 'gemini' && models.geminiPro && models.geminiPro !== models.gemini
        ? [[p, models.gemini, 'principal'], [p, models.geminiPro, `puissant, ${{ off: 'en option', render: 'pour les rendus', all: 'partout' }[config.generation?.pro || 'off'] || 'en option'}`]]
        : [[p, models[p], '']]);
      const res = await Promise.all(checks.map(async ([p, m, role]) => ({ ...(await checkProvider(p, m, { live: !!args.live })), role })));
      for (const r of res) console.log(`  ${r.ok ? '✓' : r.kind === 'missing_key' ? '–' : '✖'} ${PROVIDERS[r.provider].label.padEnd(7)} ${r.model.padEnd(24)} ${r.ok ? 'OK' : r.message}${r.role ? ` (${r.role})` : ''}`);
      const off = Object.keys(PROVIDERS).filter(p => !active.includes(p));
      if (off.length) console.log(`  · ${off.map(p => PROVIDERS[p].label).join(', ')} : désactivés (design.config.json → "providers" pour les réactiver)`);
      const ok = res.filter(r => r.ok).length;
      const usable = res.find(r => r.ok && r.model === modelFor(r.provider, 'render', models, config));
      console.log(`\n${usable ? 'Prêt : la comparaison (3 directions), la critique et la fusion sont possibles.' : 'Ajoute la clé GEMINI_API_KEY dans .env (https://aistudio.google.com/apikey).'}`);
      const judge = models.judge;
      if (active.length > 1 && !res.find(r => r.provider === judge)?.ok && ok) console.log(`⚠ Le juge (${judge}) n'est pas disponible : un autre modèle fera la critique et la fusion.`);
      if (!args.live && ok) console.log('Clés et modèles valides. Un quota ou un crédit épuisé ne se voit qu\'en générant : getdesign doctor --live (quelques tokens).');
      if (res.some(r => !r.ok && r.kind !== 'missing_key')) process.exitCode = 1;
      break;
    }
    case 'import': {
      const dir = designDir();
      if (!args._.length) throw new Error('Donne au moins une URL ou un fichier, ex : getdesign import https://dribbble.com/shots/123 capture.png');
      const tags = typeof args.tags === 'string' ? args.tags.split(',').map(s => s.trim()).filter(Boolean) : undefined;
      const capture = args.capture === undefined ? 'auto' : args.capture !== false;
      const note = typeof args.note === 'string' ? args.note : undefined;
      let failed = 0;
      for (const item of args._) {
        try {
          const isUrl = /^https?:\/\//i.test(item);
          const research = { kind: str(args.kind), screen: str(args.screen), product: str(args.product), verdict: str(args.verdict), circle: str(args.circle), patterns: args.pattern, keep: str(args.keep), avoid: str(args.avoid) };
          const { ref, warnings, duplicate } = isUrl
            ? await importUrl(dir, item, { capture, note, tags, force: !!args.force, ...research })
            : importFile(dir, item, { url: typeof args.url === 'string' ? args.url : undefined, note, tags, ...research });
          const colors = (ref.colors || []).map(c => c.hex).join(' ');
          console.log(`${duplicate ? '•' : '✓'} ${ref.title || item}${ref.image ? ` → moodboard/${ref.image}` : ''}${ref.via && !duplicate ? ` (${ref.via})` : ''}${colors ? `\n    ${colors}` : ''}`);
          for (const w of warnings) console.log(`    ⚠ ${w}`);
        } catch (e) {
          failed++;
          console.error(`✖ ${item}\n    ${e.message}`);
        }
      }
      if (failed) process.exitCode = 1;
      break;
    }
    case 'refs':
    case 'ref': {
      const dir = designDir();
      const [action, ...ids] = args._;
      if (!action || action === 'list' || action === 'ls') {
        const refs = readRefs(dir).refs || [];
        if (!refs.length) { console.log('Moodboard vide. Ajoute des références avec getdesign import <url>.'); break; }
        for (const r of refs) {
          const tag = (r.tags || []).length ? `  [${r.tags.join(', ')}]` : '';
          const todo = !(r.patterns || []).length && r.verdict !== 'avoid' ? '  (patterns à extraire)' : '';
          const info = [r.verdict === 'avoid' ? 'À ÉVITER' : '', r.kind, r.screen && `écran ${r.screen}`, r.product].filter(Boolean).join(' · ');
          console.log(`${r.id}  ${r.title || r.url || '(sans titre)'}${info ? `  — ${info}` : ''}${tag}${todo}${r.image ? `\n    moodboard/${r.image}` : ''}`);
        }
        console.log(`\n${refs.length} référence${refs.length > 1 ? 's' : ''}.`);
      } else if (action === 'set') {
        if (ids.length !== 1) throw new Error('Usage : getdesign refs set <id> --keep "…" --avoid "…" [--note "…"] [--tags a,b] [--title "…"]');
        const fields = { keep: str(args.keep), avoid: str(args.avoid), note: str(args.note), title: str(args.title), url: str(args.url),
          kind: str(args.kind), screen: str(args.screen), product: str(args.product), verdict: str(args.verdict), circle: str(args.circle), addPatterns: args.pattern };
        if (typeof args.tags === 'string') fields.tags = args.tags.split(',').map(s => s.trim()).filter(Boolean);
        if (Object.values(fields).every(v => v === undefined)) throw new Error('Rien à modifier : donne --keep, --avoid, --pattern, --kind, --screen, --product, --verdict, --note, --tags, --title ou --url.');
        const r = updateRef(dir, ids[0], fields);
        console.log(`✓ ${r.id}  ${r.title || r.url}`);
      } else if (['remove', 'rm', 'delete'].includes(action)) {
        if (!ids.length) throw new Error('Usage : getdesign refs remove <id>…');
        for (const id of ids) { const r = removeRef(dir, id); console.log(`✓ retirée : ${r.id}  ${r.title || r.url}`); }
      } else throw new Error(`Action inconnue : ${action}. Utilise getdesign refs, refs set ou refs remove.`);
      break;
    }
    default:
      console.log(HELP);
      if (cmd && cmd !== 'help' && !cmd.startsWith('-')) { console.error(`✖ Commande inconnue : ${cmd}`); process.exitCode = 1; }
  }
} catch (e) {
  console.error('✖ ' + (e.message || e));
  process.exitCode = 1;
}
