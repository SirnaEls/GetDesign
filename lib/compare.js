// Comparaison pensée pour DIVERGER puis laisser l'utilisateur choisir.
// Par défaut, un seul modèle (Gemini) produit 3 directions : la divergence vient alors des lectures
// séquentielles, de familles imposées en liste courte, d'une température qui monte et d'un juge de divergence.
//
// Pourquoi : envoyer le même prompt très directif aux trois modèles, puis fusionner, donne trois fois
// la même réponse médiane, encore lissée par la fusion. Ici :
//   1. Lectures (séquentielles) : chaque modèle écrit sa lecture du contexte (références d'ancrage,
//      structure, palette, typo, images, mouvement, signature). Le 2e voit la 1re, le 3e voit les deux,
//      et doit proposer une AUTRE lecture défendable. On n'impose aucune personnalité : on interdit
//      seulement les doublons. L'ordre change à chaque comparaison.
//   2. Rendu (parallèle) : chaque modèle rend sa propre lecture en HTML.
//   3. Captures : chaque proposition est rendue dans un vrai navigateur (PNG), au format de la demande.
//   4. Critique : le juge compare les rendus axe par axe. Il ne fusionne PAS.
//   5. Fusion à la demande (fuse) : uniquement ce que l'utilisateur a choisi de garder.
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { knowhowBrief } from './knowhow.js';
import { uxBrief } from './ux.js';
import { createServer } from 'node:http';
import { join, normalize, sep, extname } from 'node:path';
import { bankLevelShots } from './bank.js';
import { buildContext, moodboardImages, levelRefs, listVersions, readConfig, loadEnv, readJson, tokensAreTemplate } from './context.js';
import { buildTokens } from './tokens.js';
import { generate, extractHtml, DEFAULT_MODELS, PROVIDERS, availableProviders, activeProviders, modelFor, costOf, pickProvider, missingKeyMessage } from './models.js';
import { findBrowser } from './importer.js';
import { capturePages } from './scrape.js';
import { checkUrl, serveForCheck } from './check.js';
import { familyCatalogue, familyGuidance, findFamily, listFamilies } from './library.js';
import { tasteForPrompt, explorationBrief, favoredFamilies } from './taste.js';
import { critiqueProposal, retryBrief, belowBar } from './critic.js';

/** Réglages de génération : design.config.json → "generation" { effort, maxTokens: {claude,gpt,gemini}, timeoutMinutes }. */
export function generationOptions(config, provider, log = () => {}) {
  const g = config.generation || {};
  const mt = typeof g.maxTokens === 'object' ? g.maxTokens?.[provider] : g.maxTokens;
  return {
    effort: g.effort === undefined ? 'high' : g.effort || undefined,
    maxTokens: Number(mt) || undefined,
    timeoutMs: (Number(g.timeoutMinutes) || 15) * 60_000,
    onRetry: (err, ms) => log(`↻ ${err.message} · nouvel essai dans ${Math.round(ms / 1000)} s`),
  };
}

/* ---------- Prompts ---------- */

// Pas de noms de marques « à imiter » : ils tirent toutes les propositions vers le même look.
const BASE = `Tu es directeur artistique et designer d'interface du niveau des studios primés (Awwwards, Apple Design Awards). Le contexte du projet (concept, brief, vision, parcours, règles, références brutes avec leurs mesures, images) est ta matière première : tu le lis, tu l'interprètes, tu prends position. Le concept (idée, territoire, moment signature) est le cap commun ; « la version à battre » décrit ce qu'un simple prompt produirait : tu dois en être loin. Les références viennent souvent d'autres domaines : on en reprend des principes, des mesures et des techniques, jamais leur code ni leurs visuels. Les règles du projet et la liste anti-slop de rules.md sont des garde-fous, pas un style à appliquer.`;

const READING_SYSTEM = `${BASE}

Étape 1 sur 2 : tu n'écris pas encore d'interface. Tu écris ta LECTURE du contexte pour la demande : la direction que tu vas rendre, justifiée par les références et le brief.

Réponds uniquement par un bloc \`\`\`json avec ces champs :
{
  "nom": "2 à 4 mots qui décrivent la lecture (pas un nom de marque)",
  "famille": "id d'une famille du catalogue fourni (minimal, editorial…), ou « autre : nom » si aucune ne convient",
  "these": "une phrase : ce que l'écran doit faire ressentir et par quel moyen",
  "ancrages": [{ "reference": "titre exact d'une référence retenue", "ce_que_j_en_prends": "précis et mesurable" }],
  "structure": { "archetype": "l'organisation de l'écran en quelques mots (ex : liste éditoriale, grille de portraits, plein écran, pile de cartes, index alphabétique…)", "de_haut_en_bas": ["zone : contenu, taille, alignement"], "point_focal": "…" },
  "palette": { "--color-bg": "#…", "--color-fg": "#…", "--color-accent": "#…", "…": "rôle de chaque token couleur utilisé" },
  "typographie": { "titres": "famille (Google Fonts ou système), taille, graisse, interlettrage", "corps": "…", "details": "chiffres, labels, arabe…" },
  "images": "comment les images de contenu sont utilisées : taille, forme, recadrage, traitement",
  "mouvement": ["déclencheur → effet, durée, courbe (2 à 4 micro-interactions utiles)"],
  "signature": "le détail qui rend la proposition reconnaissable entre mille",
  "moment_signature": "comment cet écran fait vivre le moment signature du concept (ou le prépare) : déclencheur, ce qui se passe, durée",
  "emprunts": ["technique ou principe précis → référence d'origine → comment tu l'adaptes ici (mesures)"],
  "matiere": "texture, profondeur, lumière, grain, images : ce qui donne de la matière au lieu d'aplats génériques",
  "loin_de_la_version_a_battre": "en quoi ce n'est PAS ce qu'un simple prompt aurait donné",
  "risque": "ce qui peut mal tourner avec cette lecture"
}
2 à 4 ancrages, 2 à 4 emprunts. Chaque choix se justifie par une référence ou par le brief. Les contraintes explicites de la demande s'imposent. Le catalogue de familles est une palette d'options, pas une obligation : choisis celle que ta lecture appelle.`;

const RENDER_SYSTEM = `${BASE}

Étape 2 sur 2 : tu rends ta lecture (fournie plus bas) en une interface. Ta lecture est ton contrat : structure, palette, typographie, images, mouvement et signature doivent s'y voir. Ne la ramène pas vers un design standard ; si un point de ta lecture se révèle faux en le dessinant, corrige-le et dis-le.

Niveau attendu : une interface qu'on pourrait montrer sur Awwwards ou dans une keynote, pas un gabarit propre. Concrètement :
- Typographie expressive et maîtrisée : vraie échelle (contrastes de taille francs), interlignage et interlettrage réglés à la main, chiffres tabulaires où il faut ; une écriture non latine traitée avec autant de soin que le latin (police dédiée, taille et ligne de base calées).
- Composition : un rythme, de la tension, des vides voulus ; pas une pile de cartes identiques.
- Matière : profondeur, lumière, grain, images réelles bien cadrées ; pas d'aplats génériques ni de dégradés décoratifs.
- Mouvement chorégraphié : entrées échelonnées, transitions avec des courbes choisies (pas « ease » partout), le moment signature réellement animé.
- Finitions : états, focus, micro-détails (séparateurs, labels, compteurs) qui montrent qu'un humain exigeant est passé par là.

Exigences :
- Copy réelle et spécifique au produit, dans la langue du brief. Pas de lorem ipsum ni de formule marketing creuse.
- Variables CSS des tokens partout (var(--color-…), var(--font-…), var(--spacing-…)…) ; les valeurs de ta palette se posent dans un bloc :root, pas en dur dans les règles.
- Images : utilise les images de contenu listées (chemins /design/assets/… tels quels). S'il n'y en a pas, un aplat neutre au bon ratio prévu pour une vraie photo, ou des initiales. Ne dessine jamais le visage ou le portrait d'une personne réelle (illustration, SVG, emoji).
- Mouvement : implémente les micro-interactions de ta lecture (CSS, et un peu de JS si besoin), avec prefers-reduced-motion.
- États utiles visibles (en cours de lecture, sélection, focus), contrastes WCAG AA, cibles ≥ 44 px sur mobile.

Format : un seul fichier HTML autonome dans un bloc \`\`\`html. Dans le <head>, mets exactement <link rel="stylesheet" href="/tokens.css">, puis le <link> Google Fonts de ta typographie si besoin, puis ton <style>. Aucun framework CSS. Après le bloc, 3 lignes maximum sur ce que tu as dû ajuster par rapport à ta lecture.`;

const CRITIQUE_SYSTEM = `Tu es directeur de création. On te montre plusieurs propositions pour la même demande, chacune issue d'une lecture différente du même contexte (lecture + rendu réel en capture + code). Ton rôle est d'aider l'utilisateur à CHOISIR, pas de faire une moyenne.

Réponds en Markdown, sans HTML :
## Propositions
Pour chacune : sa lecture en une ligne, ce qu'elle fait mieux que les autres, ses défauts par rapport au brief, aux règles et aux références (précis : quelle zone, quelle valeur). Note /10.
## Axe par axe
Un tableau : structure, palette, typographie, images, mouvement, copy → la proposition la plus forte et pourquoi.
## Sont-elles vraiment différentes ?
Si deux propositions se ressemblent (même structure, même palette), dis lesquelles et sur quoi.
## Combinaisons
2 ou 3 combinaisons qui tiendraient (ex : « structure de X + palette de Y »), et celles qui ne tiendraient pas, avec la raison.`;

const FUSE_SYSTEM = `${BASE}

L'utilisateur a comparé plusieurs propositions et dit précisément ce qu'il garde de chacune. Tu construis la combinaison qu'il a choisie, et rien d'autre :
- Prends chaque axe dans la proposition indiquée. N'emprunte rien à une proposition rejetée.
- Garde le caractère de la proposition qui donne la structure (sa signature) : n'adoucis pas, ne fais pas la moyenne.
- Respecte ses commentaires.
Format : un seul fichier HTML autonome dans un bloc \`\`\`html, avec <link rel="stylesheet" href="/tokens.css"> dans le <head>. Après le bloc, 3 lignes maximum sur les arbitrages faits.`;

/* ---------- Outils ---------- */

/**
 * Crée un dossier de version unique : date-heure + slug du libellé (ou de la demande).
 * Deux comparaisons lancées la même minute avec un début de demande identique
 * n'écrivent plus dans le même dossier : la seconde reçoit -2, -3…
 */
export function createVersionDir(dir, name) {
  const base = `${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}-${slug(name || '') || 'version'}`;
  mkdirSync(join(dir, 'versions'), { recursive: true });
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    try { mkdirSync(join(dir, 'versions', id)); return { id, vdir: join(dir, 'versions', id) }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const words = s => new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2));
const jaccard = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let i = 0; for (const w of A) if (B.has(w)) i++; return i / (A.size + B.size - i); };

/** Extrait la lecture JSON d'une réponse (bloc ```json ou premier objet). */
export function parseReading(text) {
  const raw = text.match(/```json\s*([\s\S]*?)```/i)?.[1] || text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try { const r = JSON.parse(raw); if (r && typeof r === 'object') return r; } catch {}
  return null;
}

/**
 * Deux lectures sont-elles trop proches ? Même archétype de structure, ou mêmes ancrages.
 * @returns {string} la raison, ou '' si elles sont distinctes
 */
export function tooClose(a, b) {
  if (!a || !b) return '';
  const fa = findFamily(a.famille)?.id, fb = findFamily(b.famille)?.id;
  if (fa && fa === fb) return `même famille de design (« ${findFamily(b.famille).name} »)`;
  const arch = r => r.structure?.archetype || '';
  if (arch(a) && arch(b) && jaccard(arch(a), arch(b)) >= 0.5) return `même archétype de structure (« ${arch(b)} »)`;
  const anchors = r => (r.ancrages || []).map(x => x.reference || '').join(' | ');
  const A = new Set((a.ancrages || []).map(x => String(x.reference || '').toLowerCase().trim()).filter(Boolean));
  const B = (b.ancrages || []).map(x => String(x.reference || '').toLowerCase().trim()).filter(Boolean);
  if (A.size && B.length && B.filter(x => A.has(x)).length / Math.max(A.size, B.length) >= 0.67) return `mêmes références d'ancrage (${anchors(b)})`;
  // Un seul modèle retombe volontiers sur les mêmes couleurs et la même police : on le voit aussi.
  const [ba, bb, aa, ab] = [paletteColor(a, 'bg'), paletteColor(b, 'bg'), paletteColor(a, 'accent'), paletteColor(b, 'accent')];
  if (ba && bb && aa && ab && rgbDist(ba, bb) < 48 && rgbDist(aa, ab) < 64) return `même palette (fond et accent quasi identiques)`;
  const fa2 = titleFont(a), fb2 = titleFont(b);
  if (fa2 && fa2 === fb2 && !/^(system|sans-serif|serif)/.test(fa2)) return `même police de titres (« ${fa2} »)`;
  return '';
}

const hexRgb = v => {
  const m = String(v || '').match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
};
const rgbDist = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
/** Couleur d'un rôle (bg, accent) dans la palette d'une lecture : clé qui contient le rôle. */
function paletteColor(r, role) {
  const pal = r?.palette || {};
  const key = Object.keys(pal).find(k => new RegExp(role === 'bg' ? '(^|-)(bg|background|fond)\\b' : '(^|-)(accent|primary)\\b', 'i').test(k));
  return key ? hexRgb(pal[key]) : null;
}
const titleFont = r => String(r?.typographie?.titres || '').toLowerCase().match(/^[^,\d(]+/)?.[0].replace(/["']/g, '').trim() || '';

const readingSummary = (p, r) => {
  if (!r) return '';
  const pal = Object.entries(r.palette || {}).filter(([, v]) => /#[0-9a-f]{3,6}/i.test(String(v))).slice(0, 4).map(([k, v]) => `${k} ${String(v).match(/#[0-9a-f]{3,6}/i)[0]}`).join(', ');
  return `- **${PROVIDERS[p]?.label || p}** · « ${r.nom || '?'} »${r.famille ? ` (famille : ${r.famille})` : ''} : ${r.these || ''}\n  Structure : ${r.structure?.archetype || '?'} · Ancrages : ${(r.ancrages || []).map(a => a.reference).join(', ') || '?'} · Signature : ${r.signature || '?'}${pal ? `\n  Palette : ${pal}` : ''}${r.typographie?.titres ? ` · Titres : ${r.typographie.titres}` : ''}`;
};

/** Format de capture : design.config.json → generation.viewport, sinon déduit de la demande (mobile, 390px…). */
export function viewportFor(task, config = {}) {
  const v = config.generation?.viewport;
  if (v?.width) return { width: Number(v.width), height: Number(v.height) || 900 };
  const px = Number(task.match(/\b(3[2-9]\d|4[0-3]\d)\s*px\b/i)?.[1]);
  if (px) return { width: px, height: 844 };
  if (/\b(mobile|pwa|iphone|android|smartphone)\b/i.test(task)) return { width: 390, height: 844 };
  return { width: 1440, height: 900 };
}

/** Serveur statique éphémère : /tokens.css et /design/… comme dans le Studio, pour les captures. */
async function staticServer(dir) {
  const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const p = path === '/tokens.css' ? join(dir, 'build', 'tokens.css') : path.startsWith('/design/') ? normalize(join(dir, path.slice(8))) : null;
    if (!p || !(p === dir || p.startsWith(dir + sep)) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(ok => { server.closeAllConnections?.(); server.close(ok); }) };
}

/** Capture chaque fichier HTML en PNG (même nom). Renvoie les fichiers capturés ; silencieux sans navigateur. */
export const captureVersions = (dir, id, files, viewport, log, opts) => captureFiles(dir, `versions/${id}`, files, viewport, log, opts);

/** Capture des fichiers HTML d'un sous-dossier de design/ (ex : bench/<id>/claude) en PNG. */
export async function captureFiles(dir, rel, files, viewport, log = () => {}, { frames } = {}) {
  const id = rel;
  if (!files.length || !findBrowser()) return [];
  const srv = await staticServer(dir);
  const done = [];
  try {
    const pages = files.map(f => ({ f, url: `${srv.url}/design/${id}/${f}`, out: join(dir, ...id.split('/'), f.replace(/\.html$/, '.png')) }));
    const ok = await capturePages(pages, viewport, { log, frames }).catch(e => { log(`⚠ Captures : ${e.message}`); return []; });
    for (const x of pages) if (ok.includes(x.out)) done.push(x.f);
  } finally { await srv.close(); }
  return done;
}

const pngOf = (vdir, file) => {
  const p = join(vdir, file.replace(/\.html$/, '.png'));
  return existsSync(p) ? { mime: 'image/png', data: readFileSync(p).toString('base64') } : null;
};

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- Directions ---------- */

/** Températures des lectures quand un seul modèle fait toutes les directions (Gemini recommande ≥ 1.0). */
export const DEFAULT_TEMPERATURES = [1.0, 1.35, 1.7];

/**
 * Plan des directions.
 * - Un seul fournisseur (Gemini par défaut) : N directions (gemini-1, gemini-2…), chacune à sa température,
 *   de la plus sage à la plus libre ; la dernière est la piste d'exploration.
 * - Plusieurs fournisseurs (s'ils sont activés) : une direction par fournisseur, id = fournisseur, comme avant.
 */
export function planSlots(providers, config = {}, directions) {
  const g = config.generation || {};
  const n = Math.max(1, Math.min(6, Number(directions ?? g.directions) || 1));
  const temps = Array.isArray(g.temperatures) && g.temperatures.length ? g.temperatures.map(Number) : DEFAULT_TEMPERATURES;
  if (providers.length === 1 && n > 1) {
    const p = providers[0];
    return Array.from({ length: n }, (_, i) => ({
      id: `${p}-${i + 1}`, provider: p, label: `${PROVIDERS[p].label} · direction ${i + 1}`,
      ...(p === 'gemini' ? { temperature: temps[Math.min(i, temps.length - 1)] } : {}),
    }));
  }
  return providers.map(p => ({ id: p, provider: p, label: PROVIDERS[p].label }));
}

/**
 * Familles proposées à une direction qui suit : quelques familles pas encore prises, tirées au hasard.
 * Pas de personnalité figée : la direction choisit dans la liste (ou hors catalogue) ce que le contexte défend.
 */
export function familyShortlist(taken = [], { size = 3, random = Math.random, families = listFamilies() } = {}) {
  const used = new Set(taken.map(f => findFamily(f, families)?.id || f).filter(Boolean));
  const rest = families.filter(f => !used.has(f.id));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return rest.slice(0, size);
}

const shortlistBrief = (taken, list) => list.length
  ? `\n\n# Ta famille de design\n\nLes directions précédentes ont pris : ${taken.map(f => findFamily(f)?.name || f).join(', ')}. Pour que les propositions soient vraiment différentes, prends ta famille parmi celles-ci (tirées au hasard parmi celles qui restent) :\n${list.map(f => `- \`${f.id}\` · ${f.name} : ${f.resume}`).join('\n')}\nou, si aucune ne tient pour ce brief, une famille hors catalogue (« autre : nom ») différente des précédentes. Le choix reste le tien : prends celle que le contexte défend le mieux.`
  : '';

const DIVERGENCE_SYSTEM = `Tu compares plusieurs propositions d'interface pour la même demande (captures, sinon code). Une seule question : sont-elles VRAIMENT différentes (organisation de l'écran, palette, typographie, traitement des images, densité, signature), ou est-ce la même idée déclinée ? Tu ne dis pas laquelle est la meilleure et tu ne pousses vers aucun style.

Réponds uniquement par un bloc \`\`\`json :
{ "paires": [{ "a": "id", "b": "id", "similarite": 0, "pourquoi": "ce qui est identique, précis (zone, valeur)" }] }
similarite : 0 = rien en commun, 10 = interchangeables. Donne toutes les paires.`;

/** Lit la réponse du juge de divergence : [{a, b, similarite, pourquoi}]. */
export function parseDivergence(text = '') {
  const raw = text.match(/```json\s*([\s\S]*?)```/i)?.[1] || text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try {
    const j = JSON.parse(raw);
    return (j.paires || j.pairs || []).filter(x => x && x.a && x.b).map(x => ({ a: String(x.a), b: String(x.b), similarite: Math.max(0, Math.min(10, Number(x.similarite) || 0)), pourquoi: String(x.pourquoi || '').slice(0, 400) }));
  } catch { return []; }
}

const divergenceBrief = (other, pair, reading) => `\n\n# Trop proche d'une autre proposition\n\nUn juge a vu ton rendu à côté de celui de « ${other} » : similarité ${pair.similarite}/10 (${pair.pourquoi || 'même idée'}).${reading ? `\nSa lecture : ${reading.nom || ''} · ${reading.structure?.archetype || ''} · palette ${JSON.stringify(reading.palette || {})}` : ''}\n\nGarde ta lecture et ta famille, mais rends-la de façon à ce qu'on ne puisse pas confondre les deux : accentue ce qui distingue ta lecture (structure, palette, typographie, images, signature). N'emprunte rien à l'autre.`;

/* ---------- Coût ---------- */

const tok = s => Math.ceil(String(s || '').length / 3.5);
const IMG_TOKENS = 1120; // une image jointe (résolution haute de Gemini)
// Sortie estimée par étape, réflexion comprise.
const OUT = { reading: 4500, render: 18000, critic: 2500, divergence: 2500, critique: 6000, fuse: 18000 };

/** "0,42 $" */
export const formatUsd = x => x == null ? '?' : x > 0 && x < 0.01 ? '< 0,01 $' : `${x.toFixed(2).replace('.', ',')} $`;

const withPro = (config, pro) => pro === undefined ? config : { ...config, generation: { ...(config.generation || {}), pro } };

function resolveProviders(config, only) {
  const wanted = (only?.length ? only : activeProviders(config)).filter(p => PROVIDERS[p]);
  return wanted.length ? wanted : activeProviders(config);
}

/**
 * Estimation du coût d'une comparaison AVANT de la lancer (aucun appel). Fourchette : sans reprise → avec
 * toutes les reprises possibles (critique banale, juge de divergence). Précision ±40 % : la réflexion varie.
 * @returns {{min:number|null, max:number|null, calls:{min:number,max:number}, slots:number, models:string[], lines:object[], unknownPrice:boolean, missingKeys:string[]}}
 */
export function estimateCompare(dir, task = '', { only, directions, images = true, judge = true, critic, diverge = true, pro } = {}) {
  loadEnv(dir);
  const config = withPro(readConfig(dir), pro);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const providers = resolveProviders(config, only);
  const slots = planSlots(providers, config, directions);
  const tokensMode = config.generation?.tokens || (tokensAreTemplate(dir) ? 'open' : 'strict');
  let context = '';
  try { context = buildContext(dir, { tokensMode }); } catch {}
  const nImg = images ? moodboardImages(dir, { task }).length : 0;
  const ctxT = tok(context) + tok(task) + 80;
  const judgeP = [models.judge, ...providers].find(p => providers.includes(p)) || providers[0];
  const criticMode = critic === false ? 'off' : critic || config.generation?.critic || 'retry';
  const single = new Set(slots.map(s => s.provider)).size === 1 && slots.length > 1;
  const divMode = config.generation?.divergence || (single ? 'retry' : 'off');
  const lines = [];
  const add = (label, provider, step, inT, outT, n = 1, optional = false) => {
    const model = modelFor(provider, step, models, config);
    const u = { in: inT * n, out: outT * n };
    lines.push({ label, model, n, optional, ...u, usd: costOf(model, u, { pricing: config.pricing }) });
  };
  if (diverge) slots.forEach((s, i) => add('Lecture', s.provider, 'reading', ctxT + tok(familyCatalogue()) + 500 * i + nImg * IMG_TOKENS + 400, OUT.reading));
  const renderIn = ctxT + 1500 + (nImg + 2) * IMG_TOKENS;
  slots.forEach(s => add('Rendu', s.provider, 'render', renderIn, OUT.render));
  if (diverge && slots.length >= 2 && divMode !== 'off') {
    add('Juge de divergence', judgeP, 'divergence', slots.length * (IMG_TOKENS + 1500) + 600, OUT.divergence);
    if (divMode === 'retry') add('Reprise si trop proches', slots.at(-1).provider, 'render', renderIn + 800, OUT.render, 1, true);
  }
  if (criticMode !== 'off') {
    const refImgs = images ? Math.min(3, nImg) : 0; // références de niveau jointes au critique
    add('Critique visuelle', judgeP, 'critic', 16000 + IMG_TOKENS * (1 + refImgs), OUT.critic, slots.length);
    if (criticMode === 'retry') {
      slots.forEach(s => add('Reprise si banale', s.provider, 'render', renderIn + 800, OUT.render, 1, true));
      add('Critique après reprise', judgeP, 'critic', 16000 + IMG_TOKENS * (1 + refImgs), OUT.critic, slots.length, true);
    }
  }
  if (judge && slots.length >= 2) add('Critique comparative', judgeP, 'critique', ctxT + slots.length * (14000 + IMG_TOKENS), OUT.critique);
  const sum = (ls, k) => ls.reduce((a, l) => a + l[k], 0);
  const unknownPrice = lines.some(l => l.usd === null);
  const base = lines.filter(l => !l.optional);
  const ready = availableProviders();
  return {
    slots: slots.length, directions: slots.map(s => s.id), providers, models: [...new Set(lines.map(l => l.model))],
    calls: { min: sum(base, 'n'), max: sum(lines, 'n') },
    tokens: { in: sum(base, 'in'), out: sum(base, 'out') },
    min: unknownPrice ? null : sum(base, 'usd'), max: unknownPrice ? null : sum(lines, 'usd'),
    lines, unknownPrice, images: nImg, pro: config.generation?.pro || 'off',
    missingKeys: providers.filter(p => !ready.includes(p)).map(p => PROVIDERS[p].env),
    maxCostUsd: Number(config.generation?.maxCostUsd) || null,
  };
}

export const estimateLine = e => `Coût estimé : ${e.min === null ? 'prix inconnu pour ' + e.models.join(', ') : e.min === e.max ? formatUsd(e.max) : `${formatUsd(e.min)} à ${formatUsd(e.max)}`} · ${e.calls.min}${e.calls.max > e.calls.min ? ` à ${e.calls.max}` : ''} appels · ${e.slots} direction${e.slots > 1 ? 's' : ''} · ${e.models.join(' + ')}`;

/* ---------- Comparaison ---------- */

/**
 * @param {{only?: string[], directions?: number, pro?: 'off'|'render'|'all', force?: boolean, judge?: boolean, images?: boolean,
 *          label?: string, diverge?: boolean, capture?: boolean, log?: Function}} opts
 *   diverge false : une seule étape (même demande à chacun, sans lecture préalable).
 *   force : passe outre generation.maxCostUsd.
 */
export async function compare(dir, task, { only, directions, pro, force = false, judge = true, images = true, label, diverge = true, capture = true, critic, explore, screen, random = Math.random, log = () => {} } = {}) {
  loadEnv(dir);
  const config = withPro(readConfig(dir), pro);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const ready = availableProviders();
  const wanted = resolveProviders(config, only);
  const missing = wanted.filter(p => !ready.includes(p));
  const available = wanted.filter(p => ready.includes(p));
  if (!available.length) throw new Error(missingKeyMessage({ ...config, providers: wanted }));
  if (missing.length) log(`⚠ Ignorés (clé manquante) : ${missing.map(p => PROVIDERS[p].env).join(', ')}`);

  // Coût estimé, annoncé avant tout appel. generation.maxCostUsd : plafond (force pour passer outre).
  const est = estimateCompare(dir, task, { only: available, directions, images, judge, critic, diverge });
  log(`≈ ${estimateLine(est)}`);
  if (est.maxCostUsd && est.max !== null && est.max > est.maxCostUsd && !force) {
    throw Object.assign(new Error(`Coût estimé jusqu'à ${formatUsd(est.max)}, au-dessus de ton plafond (generation.maxCostUsd = ${formatUsd(est.maxCostUsd)}). Relance avec --yes (Studio : confirme), baisse le nombre de directions ou choisis un modèle moins cher (Hydrogen).`), { kind: 'cost', estimate: est });
  }

  // L'ordre décide qui lit en premier : il change à chaque fois (ou fixé par generation.order). Un seul modèle : ordre fixe.
  const order = Array.isArray(config.generation?.order) ? config.generation.order.filter(p => available.includes(p)) : [];
  const providers = order.length ? [...order, ...available.filter(p => !order.includes(p))] : shuffle(available);
  const slots = planSlots(providers, config, directions);
  const slotOf = Object.fromEntries(slots.map(s => [s.id, s]));
  const single = new Set(slots.map(s => s.provider)).size === 1 && slots.length > 1;
  const mdl = (s, step) => modelFor(s.provider, step, models, config);

  // Coût réel : tokens rapportés par l'API à chaque appel.
  const cost = { usd: 0, in: 0, out: 0, calls: 0, unknown: false };
  const track = model => u => {
    cost.calls++; cost.in += u.in; cost.out += u.out;
    const c = costOf(model, u, { pricing: config.pricing });
    if (c === null) cost.unknown = true; else cost.usd += c;
    meta.cost = { ...cost, usd: Math.round(cost.usd * 10000) / 10000 };
  };
  const opts = (provider, model) => ({ ...generationOptions(config, provider, log), model, onUsage: track(model) });

  if (!existsSync(join(dir, 'build', 'tokens.css'))) await buildTokens(dir);
  const tokensMode = config.generation?.tokens || (tokensAreTemplate(dir) ? 'open' : 'strict');
  const context = buildContext(dir, { tokensMode });
  const imgs = images ? moodboardImages(dir, { task }) : [];
  const ctx = `# Contexte design du projet\n\n${context}\n\n# Demande\n\n${task}`;
  if (tokensMode === 'open') log('ℹ Tokens encore par défaut : chaque proposition définit sa propre palette.');

  const { id, vdir } = createVersionDir(dir, label || screen || task);
  const meta = {
    task, ...(label ? { label } : {}), ...(screen ? { screen } : {}), createdAt: new Date().toISOString(), mode: diverge ? 'diverge' : 'direct',
    order: slots.map(s => s.id), slots: slots.map(s => ({ ...s, model: mdl(s, 'render') })), labels: Object.fromEntries(slots.map(s => [s.id, s.label])),
    tokens: tokensMode, models: {}, status: {}, images: imgs.length, readings: {},
    estimate: { min: est.min, max: est.max, calls: est.calls, models: est.models },
  };
  const save = () => writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  writeFileSync(join(vdir, 'prompt.md'), `# Demande\n\n${task}\n`);
  const lbl = k => slotOf[k]?.label || PROVIDERS[k]?.label || k;
  const fail = (k, e, step) => {
    meta.status[k] = 'error';
    meta.errors = { ...(meta.errors || {}), [k]: `${step ? step + ' : ' : ''}${String(e.message || e).slice(0, 500)}` };
    if (e.kind) meta.errorKinds = { ...(meta.errorKinds || {}), [k]: e.kind };
    log(e.provider ? `✖ ${single ? `${lbl(k)} · ` : ''}${e.message}` : `✖ ${lbl(k)} : ${e.message}`);
  };
  // Arrêt (Ctrl+C, kill) : les étapes en cours passent à "interrupted" au lieu de rester en cours pour toujours.
  const onStop = sig => {
    for (const [k, v] of Object.entries(meta.status)) if (v === 'running' || v === 'reading') meta.status[k] = 'interrupted';
    try { save(); } catch {}
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onStop); process.once('SIGTERM', onStop);
  for (const s of slots) { meta.models[s.id] = mdl(s, 'render'); meta.status[s.id] = diverge ? 'reading' : 'running'; }
  save();
  log(`→ ${single ? `${slots.length} directions par ${PROVIDERS[slots[0].provider].label} (${[...new Set([mdl(slots[0], 'reading'), mdl(slots[0], 'render')])].join(' + ')})` : slots.map(s => `${s.label} (${mdl(s, 'render')})`).join(', ')}${imgs.length ? ` + ${imgs.length} image(s) du moodboard` : ''}`);

  // 1. Lectures, l'une après l'autre : chacune voit les précédentes et doit s'en distinguer.
  const readings = {};
  // Familles et goût : le catalogue est une palette d'options ; le goût appris (propre au projet) ne va qu'aux
  // lectures « dans le goût ». La dernière lecture est la piste d'exploration : elle l'ignore et change de famille.
  // Un seul modèle : il retomberait sur la même idée. Chaque direction qui suit reçoit donc quelques familles pas
  // encore prises (tirées au hasard), une température plus haute, et le juge de divergence vérifie les rendus.
  const families = `\n\n# Familles de design (options, pas une consigne)\n\n${familyCatalogue()}`;
  const taste = tasteForPrompt(dir);
  const explorer = diverge && slots.length >= 2 && (explore ?? config.taste?.explore) !== false ? slots.at(-1).id : null;
  if (explorer) meta.explore = explorer;
  // Direction principale déjà travaillée par Claude Code (atelier) sur le même écran : Gemini explore une ALTERNATIVE.
  const craft = listVersions(dir).filter(v => v.mode === 'craft' && (!screen || !v.screen || String(v.screen).toLowerCase() === String(screen).toLowerCase()))[0];
  const craftReadings = craft ? Object.entries(craft.readings || {}).slice(0, 2).map(([q, r]) => [`Atelier (${craft.label || craft.id}, ${q})`, r]) : [];
  if (craftReadings.length) { meta.alternativeTo = craft.id; log(`ℹ Direction d'atelier trouvée (${craft.id}) : Gemini explore une alternative.`); }
  if (diverge) {
    for (const s of slots) {
      const k = s.id;
      const prior = [...craftReadings, ...Object.entries(readings)];
      const taken = prior.map(([, r]) => r.famille).filter(Boolean);
      const mine = k === explorer ? explorationBrief(dir, taken) : taste ? `\n\n${taste}` : '';
      const pick = single && prior.length ? shortlistBrief(taken, familyShortlist(k === explorer ? [...taken, ...favoredFamilies(dir)] : taken, { random })) : '';
      const others = prior.length
        ? `\n\n# Lectures déjà proposées par d'autres designers\n\n${prior.map(([q, r]) => readingSummary(slotOf[q] ? lbl(q) : q, r)).join('\n')}\n\nPropose une AUTRE lecture défendable du même contexte : un autre archétype de structure, une autre palette, une autre typographie et d'autres ancrages (ou un autre aspect des mêmes références). Chaque choix doit se justifier par une référence ou par le brief, jamais par la seule envie d'être différent.`
        : '';
      const t0 = Date.now();
      try {
        const model = mdl(s, 'reading');
        const ask = extra => generate(s.provider, { system: READING_SYSTEM, prompt: ctx + families + mine + pick + others + extra, images: imgs, ...opts(s.provider, model), ...(s.temperature !== undefined ? { temperature: s.temperature } : {}) });
        let raw = await ask('');
        let r = parseReading(raw);
        if (!r) {
          // Réponse coupée ou hors format : on garde le texte brut et on redemande une fois, plus sèchement.
          mkdirSync(join(vdir, '_brut'), { recursive: true });
          writeFileSync(join(vdir, '_brut', `${k}-lecture.txt`), raw || '');
          log(`↻ ${lbl(k)} : lecture illisible, nouvel essai (texte brut dans _brut/)`);
          raw = await ask('\n\nIMPORTANT : réponds uniquement par le bloc ```json demandé, complet et valide, sans texte avant ni après.');
          r = parseReading(raw);
          if (!r) { writeFileSync(join(vdir, '_brut', `${k}-lecture-2.txt`), raw || ''); throw new Error('lecture illisible deux fois (JSON attendu) : texte brut dans _brut/.'); }
        }
        const clash = prior.map(([q, o]) => [q, tooClose(o, r)]).find(([, why]) => why);
        if (clash) {
          log(`↻ ${lbl(k)} : trop proche de ${lbl(clash[0])} (${clash[1]}), nouvelle lecture`);
          const again = parseReading(await ask(`\n\nTa première lecture était trop proche de celle de ${lbl(clash[0])} : ${clash[1]}. Repars du contexte et propose une lecture réellement différente sur ce point.`));
          if (again) r = again;
          const still = prior.map(([, o]) => tooClose(o, r)).find(Boolean);
          if (still) r._proche = still;
        }
        if (k === explorer) r._exploration = true;
        readings[k] = r;
        meta.readings[k] = r;
        meta.status[k] = 'running';
        log(`✓ Lecture ${lbl(k)}${k === explorer ? ' (exploration)' : ''}${s.temperature !== undefined ? ` · t° ${s.temperature}` : ''} : « ${r.nom || '?'} » · ${r.famille || 'sans famille'} · ${r.structure?.archetype || '?'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      } catch (e) { fail(k, e, 'lecture'); }
      save();
    }
    writeFileSync(join(vdir, 'readings.md'), `# Lectures\n\n${slots.filter(s => readings[s.id]).map(s => `## ${s.label} · ${readings[s.id].nom || ''}\n\n\`\`\`json\n${JSON.stringify(readings[s.id], null, 2)}\n\`\`\``).join('\n\n')}\n`);
  }

  // 2. Rendus, en parallèle : chacun rend sa propre lecture.
  const results = {};
  const renderers = diverge ? slots.filter(s => readings[s.id]) : slots;
  const renderOne = async (s, extra = '') => {
    const guide = diverge ? familyGuidance(readings[s.id]?.famille, { screen: screen || label }) : { text: '', images: [] };
    const prompt = (diverge ? `${ctx}${guide.text ? `\n\n${guide.text}` : ''}\n\n# Ta lecture (ton contrat)\n\n\`\`\`json\n${JSON.stringify(readings[s.id], null, 2)}\n\`\`\`` : ctx) + (extra ? '' : knowhowBrief(['finitions', 'anti-slop'])) + extra;
    const system = diverge ? RENDER_SYSTEM : RENDER_SYSTEM.replace('Étape 2 sur 2 : tu rends ta lecture (fournie plus bas)', 'Fais ta propre lecture du contexte, puis rends-la');
    // Sans lecture, un seul modèle n'a que la température pour diverger.
    const temp = !diverge && s.temperature !== undefined ? { temperature: s.temperature } : {};
    return generate(s.provider, { system, prompt, images: [...imgs, ...guide.images], ...opts(s.provider, mdl(s, 'render')), ...temp });
  };
  await Promise.all(renderers.map(async s => {
    const t0 = Date.now();
    try {
      const text = await renderOne(s);
      results[s.id] = extractHtml(text);
      writeFileSync(join(vdir, `${s.id}.html`), results[s.id]);
      meta.status[s.id] = 'done';
      meta.notes = { ...(meta.notes || {}), [s.id]: text.split(/```/).pop().trim().slice(0, 1200) };
      log(`✓ ${lbl(s.id)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) { fail(s.id, e, diverge ? 'rendu' : ''); }
    save();
  }));

  const BROKEN = ['missing_key', 'auth', 'model_not_found', 'quota'];
  const broken = p => slots.some(s => s.provider === p && BROKEN.includes(meta.errorKinds?.[s.id]));
  const done = () => slots.map(s => s.id).filter(k => results[k]);
  const judgeCandidates = () => [...new Set([models.judge, ...done().map(k => slotOf[k].provider)])].filter(p => available.includes(p) && !broken(p));
  // 3. Captures réelles (si un navigateur Chrome/Edge/Chromium est installé).
  const viewport = viewportFor(task, config);
  if (capture && done().length) {
    const shots = await captureVersions(dir, id, done().map(k => `${k}.html`), viewport, log);
    if (shots.length) { meta.captures = { viewport, files: shots.map(f => f.replace(/\.html$/, '.png')) }; save(); log(`✓ ${shots.length} capture(s) ${viewport.width}×${viewport.height}`); }
    else if (!findBrowser()) log('ℹ Pas de navigateur Chrome/Edge/Chromium : pas de capture, le juge lira le code.');
  }

  // 3 bis. Juge de divergence : les rendus sont-ils vraiment différents ? Le plus tardif d'une paire trop proche
  // est rendu à nouveau (une fois), en gardant sa lecture. generation.divergence : "retry" | "flag" | "off"
  // (par défaut "retry" avec un seul modèle, "off" avec plusieurs).
  const divMode = config.generation?.divergence || (single ? 'retry' : 'off');
  const divBy = judgeCandidates()[0];
  if (diverge && divMode !== 'off' && done().length >= 2 && divBy) {
    const threshold = Number(config.generation?.divergenceThreshold) || 7;
    const model = modelFor(divBy, 'divergence', models, config);
    log(`→ Juge de divergence (${model}) : les ${done().length} rendus sont-ils vraiment différents ?`);
    try {
      const list = done();
      const shots = list.map(k => ({ k, img: pngOf(vdir, `${k}.html`) }));
      const withImg = shots.filter(x => x.img).length === list.length;
      const text = await generate(divBy, {
        system: DIVERGENCE_SYSTEM, ...opts(divBy, model),
        images: withImg ? shots.map(x => ({ ...x.img, label: `Proposition ${x.k}` })) : [],
        prompt: `# Demande\n\n${task}\n\n# Propositions (ids : ${list.join(', ')})\n\n${list.map(k => `## ${k}\n\nLecture : ${readings[k]?.nom || ''} · ${readings[k]?.structure?.archetype || ''}${withImg ? '' : `\n\n\`\`\`html\n${results[k].slice(0, 20_000)}\n\`\`\``}`).join('\n\n')}`,
      });
      const pairs = parseDivergence(text).filter(x => slotOf[x.a] && slotOf[x.b] && x.a !== x.b);
      const idx = k => slots.findIndex(s => s.id === k);
      const close = pairs.filter(x => x.similarite >= threshold).sort((x, y) => y.similarite - x.similarite);
      meta.divergence = { by: model, threshold, pairs, reprises: [] };
      if (!close.length) log(`✓ Directions distinctes (similarité max ${Math.max(0, ...pairs.map(x => x.similarite))}/10)`);
      for (const x of close) {
        const later = idx(x.a) > idx(x.b) ? x.a : x.b, other = later === x.a ? x.b : x.a;
        if (meta.divergence.reprises.includes(later) || divMode !== 'retry') { log(`⚠ ${lbl(later)} et ${lbl(other)} se ressemblent (${x.similarite}/10) : ${x.pourquoi}`); continue; }
        log(`↻ ${lbl(later)} trop proche de ${lbl(other)} (${x.similarite}/10) : nouveau rendu qui garde sa lecture`);
        try {
          mkdirSync(join(vdir, '_avant-divergence'), { recursive: true });
          writeFileSync(join(vdir, '_avant-divergence', `${later}.html`), results[later]);
          results[later] = extractHtml(await renderOne(slotOf[later], divergenceBrief(lbl(other), x, readings[other])));
          writeFileSync(join(vdir, `${later}.html`), results[later]);
          if (capture) await captureVersions(dir, id, [`${later}.html`], viewport, log);
          meta.divergence.reprises.push(later);
        } catch (e) { log(`⚠ Reprise de ${lbl(later)} : ${e.message}`); }
      }
    } catch (e) { log(`⚠ Juge de divergence : ${e.message}`); }
    save();
  }

  // 3 ter. Critique visuelle, proposition par proposition, avant que l'utilisateur ne les voie.
  // generation.critic : "retry" (défaut : une reprise si banale), "flag" (signale seulement), "off".
  const criticMode = critic === false ? 'off' : critic || config.generation?.critic || 'retry';
  const bar = { banal: Number(config.generation?.criticThreshold) || 4, premium: Number(config.generation?.premiumMin) || 7, refs: Number(config.generation?.refsMin) || 7 };
  // Le critique juge aussi « posé à côté des meilleures références » : la barre vient de la banque, pas d'un prompt à froid.
  const refShots = images ? levelRefs(dir, { bar: bankLevelShots({ viewport: ((meta.captures?.viewport || viewportFor(task, config)).width || 1440) < 700 ? 'mobile' : 'desktop' }) }) : [];
  const rulesText = (() => { try { return readFileSync(join(dir, 'rules.md'), 'utf8'); } catch { return ''; } })();
  const concept = (() => { try { return readFileSync(join(dir, 'concept.md'), 'utf8'); } catch { return ''; } })();
  const criticBy = judgeCandidates()[0];
  if (criticMode !== 'off' && done().length && criticBy) {
    meta.critic = {};
    const model = modelFor(criticBy, 'critic', models, config);
    log(`→ Critique visuelle par ${PROVIDERS[criticBy].label} (chaque proposition contre sa propre lecture)…`);
    await Promise.all(done().map(async k => {
      // Garde-fou : pas de critique payée sur un rendu cassé.
      if (findBrowser() && config.generation?.preflight !== false) {
        try {
          const srv = await serveForCheck({ root: vdir, design: dir });
          let pre;
          try { pre = await checkUrl(`${srv.url}/${encodeURIComponent(`${k}.html`)}`, { viewport, app: false }); } finally { await srv.close(); }
          if (!pre.ok) {
            meta.critic[k] = { bloque: pre.blocking.map(x => x.message).slice(0, 5) };
            log(`✖ ${lbl(k)} ne se charge pas proprement, pas de critique : ${pre.blocking.map(x => x.message).join(' · ')}`);
            save();
            return;
          }
        } catch (e) { log(`⚠ Contrôle de ${lbl(k)} impossible : ${e.message}`); }
      }
      const judgeIt = () => critiqueProposal(criticBy, { html: results[k], png: pngOf(vdir, `${k}.html`), reading: readings[k], task, model, concept, rules: rulesText, refs: refShots, ux: uxBrief(dir), options: opts(criticBy, model) });
      try {
        let c = await judgeIt();
        const first = c;
        if (criticMode === 'retry' && belowBar(c, bar)) {
          log(`↻ ${lbl(k)} pas au niveau (banal ${c.banal}/10${c.premium !== undefined ? `, premium ${c.premium}/10` : ''}) : nouvelle version qui garde sa lecture`);
          mkdirSync(join(vdir, '_avant-critique'), { recursive: true });
          writeFileSync(join(vdir, '_avant-critique', `${k}.html`), results[k]);
          const text = await renderOne(slotOf[k], retryBrief(c));
          results[k] = extractHtml(text);
          writeFileSync(join(vdir, `${k}.html`), results[k]);
          if (capture) await captureVersions(dir, id, [`${k}.html`], viewport, log);
          c = { ...(await judgeIt()), avant: first.banal, ...(first.premium !== undefined ? { premiumAvant: first.premium } : {}) };
        }
        meta.critic[k] = { banal: c.banal, ...(c.premium !== undefined ? { premium: c.premium } : {}), ...(c.premiumAvant !== undefined ? { premiumAvant: c.premiumAvant } : {}), ...(c.niveau_vs_refs !== undefined ? { niveauVsRefs: c.niveau_vs_refs, ecartRefs: c.ecart_avec_refs || [] } : {}), ...(c.plus_fort_que_prompt_froid === false ? { pasMieuxQueFroid: true } : {}), ...(c.moment_signature_visible === false ? { sansMomentSignature: true } : {}), sousLeSeuil: belowBar(c, bar), signes: c.signes || [], signals: c.signals || [], propre: c.ce_qui_est_propre || '', correctif: c.correctif || '', ...(c.avant !== undefined ? { avant: c.avant } : {}) };
        log(`${belowBar(c, bar) ? '⚠' : '✓'} ${lbl(k)} : banal ${c.banal}/10${c.premium !== undefined ? ` · premium ${c.premium}/10` : ''}${c.niveau_vs_refs !== undefined ? ` · face aux refs ${c.niveau_vs_refs}/10` : ''}${c.avant !== undefined ? ` (avant reprise : banal ${c.avant}/10)` : ''}`);
      } catch (e) { log(`⚠ Critique visuelle de ${lbl(k)} : ${e.message}`); }
      save();
    }));
  }

  // 4. Critique comparative (pas de fusion). Le juge choisi, sinon un fournisseur qui a répondu ;
  // s'il échoue pour une raison qui ne passera pas en réessayant (crédit, clé, modèle), le suivant prend le relais.
  const judges = judgeCandidates();
  if (judge && done().length >= 2 && judges.length) {
    const list = done();
    const shots = list.map(k => ({ k, img: pngOf(vdir, `${k}.html`) })).filter(x => x.img).map(x => ({ ...x.img, label: `Rendu de la proposition ${lbl(x.k)}` }));
    const props = list.map(k => `## Proposition ${lbl(k)}${single ? ` (${k})` : ''}\n\n${readings[k] ? `Lecture :\n\`\`\`json\n${JSON.stringify(readings[k], null, 2)}\n\`\`\`\n\n` : ''}Code :\n\`\`\`html\n${results[k]}\n\`\`\``).join('\n\n');
    for (const [i, judgeProvider] of judges.entries()) {
      const model = modelFor(judgeProvider, 'critique', models, config);
      meta.status.critique = 'running'; meta.models.critique = `${model} (juge)`; save();
      log(`→ Critique par ${PROVIDERS[judgeProvider].label}…`);
      try {
        const text = await generate(judgeProvider, {
          system: CRITIQUE_SYSTEM, images: shots, ...opts(judgeProvider, model),
          prompt: `# Contexte design du projet\n\n${context}\n\n# Demande\n\n${task}\n\n# Propositions${shots.length ? ' (captures jointes)' : ''}\n\n${props}` +
            (meta.critic && Object.keys(meta.critic).length ? `\n\n# Notes du critique (chaque proposition jugée seule, contre sa lecture)\n\n${Object.entries(meta.critic).map(([q, c]) => `- ${lbl(q)} : banal ${c.banal}/10${c.premium !== undefined ? `, premium ${c.premium}/10` : ''}`).join('\n')}\n\nSi ta note d'une proposition s'écarte nettement de celle du critique, dis pourquoi en une ligne (c'est utile à l'utilisateur).` : ''),
        });
        writeFileSync(join(vdir, 'judge.md'), text.replace(/```html[\s\S]*?```/gi, '').trim() + '\n');
        meta.status.critique = 'done';
        if (meta.errors?.critique) delete meta.errors.critique;
        log('✓ Critique (judge.md). Garde ou rejette chaque proposition, puis : getdesign fuse');
        save();
        break;
      } catch (e) {
        meta.status.critique = 'error';
        meta.errors = { ...(meta.errors || {}), critique: String(e.message || e).slice(0, 500) };
        log(`✖ Critique : ${e.message}`);
        save();
        const next = judges[i + 1];
        if (!next || !BROKEN.includes(e.kind)) break;
        log(`↻ Le juge passe à ${PROVIDERS[next].label}`);
      }
    }
  }
  if (cost.calls) log(`≈ Coût réel : ${cost.unknown ? 'partiel, ' : ''}${formatUsd(cost.usd)} (${cost.in.toLocaleString('fr-FR')} tokens en entrée, ${cost.out.toLocaleString('fr-FR')} en sortie)`);
  save();
  process.off('SIGINT', onStop); process.off('SIGTERM', onStop);
  return { id, dir: vdir, meta };
}

/* ---------- Fusion choisie ---------- */

/** "structure:gemini, palette:claude" → [{axis:'structure', provider:'gemini'}…] (fournisseur ou nom de fichier). */
export function parsePicks(s = '') {
  return String(s).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.+?)\s*[:=]\s*(.+)$/);
    if (!m) throw new Error(`Choix illisible : « ${x} ». Format : axe:proposition, ex : structure:gemini-1,palette:gemini-3`);
    return { axis: m[1].trim(), from: m[2].trim().toLowerCase().replace(/\.html$/, '') };
  });
}

/** Dossier de version : id exact, début d'id, ou "latest". */
export function findVersion(dir, ref = 'latest') {
  const vroot = join(dir, 'versions');
  const ids = existsSync(vroot) ? readdirSync(vroot).filter(n => existsSync(join(vroot, n, 'meta.json'))) : [];
  if (!ids.length) throw new Error('Aucune comparaison dans design/versions.');
  if (!ref || ref === 'latest') return ids.map(n => [n, readJson(join(vroot, n, 'meta.json'), {}).createdAt || n]).sort((a, b) => b[1].localeCompare(a[1]))[0][0];
  if (ids.includes(ref)) return ref;
  const hits = ids.filter(n => n.startsWith(ref) || n.includes(ref));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `Version ambiguë : ${hits.join(', ')}` : `Version introuvable : ${ref}`);
}

/**
 * Construit la combinaison choisie par l'utilisateur. Sans --keep explicite, garde les propositions
 * marquées « garder » dans le Studio et exclut les rejetées.
 * @param {{keep?: string, note?: string, log?: Function}} opts
 */
export async function fuse(dir, versionRef, { keep = '', note = '', capture = true, log = () => {} } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const id = findVersion(dir, versionRef);
  const vdir = join(dir, 'versions', id);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const fb = meta.feedback || {};
  const exists = f => existsSync(join(vdir, f));
  const picks = parsePicks(keep);
  for (const k of picks) if (!exists(`${k.from}.html`)) throw new Error(`Pas de proposition « ${k.from} » dans ${id}.`);
  const rejected = Object.entries(fb).filter(([, v]) => v.verdict === 'reject').map(([f]) => f.replace(/\.html$/, ''));
  const kept = Object.entries(fb).filter(([, v]) => v.verdict === 'keep').map(([f]) => f.replace(/\.html$/, ''));
  const sources = [...new Set(picks.length ? picks.map(k => k.from) : kept)].filter(f => exists(`${f}.html`));
  if (!sources.length) throw new Error('Rien à fusionner : dis ce que tu gardes (--keep "structure:gemini-1,palette:gemini-3") ou marque des propositions « Garder » dans le Studio.');
  const clash = picks.find(k => rejected.includes(k.from));
  if (clash) log(`⚠ ${clash.from} est marquée « rejetée » dans le Studio, mais tu la cites : je la prends quand même pour « ${clash.axis} ».`);

  const fuser = pickProvider(config, models);
  if (!fuser) throw new Error(missingKeyMessage(config));
  const fuseModel = modelFor(fuser, 'fuse', models, config);
  const comments = Object.entries(fb).filter(([, v]) => v.comment).map(([f, v]) => `- ${f}${v.verdict ? ` (${v.verdict === 'keep' ? 'gardée' : 'rejetée'})` : ''} : ${v.comment}`).join('\n');
  const choice = picks.length
    ? picks.map(k => `- ${k.axis} : de la proposition ${k.from}`).join('\n')
    : `- Propositions gardées : ${sources.join(', ')} (prends le meilleur de chacune, la première donne la structure)`;
  const props = sources.map(f => `## Proposition ${f}\n\n${meta.readings?.[f] ? `Lecture :\n\`\`\`json\n${JSON.stringify(meta.readings[f], null, 2)}\n\`\`\`\n\n` : ''}\`\`\`html\n${readFileSync(join(vdir, `${f}.html`), 'utf8')}\n\`\`\``).join('\n\n');
  const shots = sources.map(f => pngOf(vdir, `${f}.html`) && { ...pngOf(vdir, `${f}.html`), label: `Rendu de ${f}` }).filter(Boolean);

  let n = 1; while (exists(n === 1 ? 'fusion.html' : `fusion-${n}.html`)) n++;
  const file = n === 1 ? 'fusion.html' : `fusion-${n}.html`;
  meta.status = { ...(meta.status || {}), [file.replace(/\.html$/, '')]: 'running' };
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  log(`→ Fusion par ${PROVIDERS[fuser].label} : ${picks.length ? picks.map(k => `${k.axis}←${k.from}`).join(', ') : sources.join(' + ')}`);
  const text = await generate(fuser, {
    system: FUSE_SYSTEM, images: shots, ...generationOptions(config, fuser, log), model: fuseModel,
    prompt: `# Contexte design du projet\n\n${buildContext(dir, { tokensMode: meta.tokens })}\n\n# Demande initiale\n\n${meta.task}\n\n# Choix de l'utilisateur\n\n${choice}${rejected.length ? `\n- Rejetées (n'en prends rien) : ${rejected.join(', ')}` : ''}${note ? `\n- Consigne : ${note}` : ''}${comments ? `\n\nCommentaires :\n${comments}` : ''}\n\n# Propositions retenues\n\n${props}`,
  });
  writeFileSync(join(vdir, file), extractHtml(text));
  const m2 = readJson(join(vdir, 'meta.json'), meta);
  m2.status = { ...(m2.status || {}), [file.replace(/\.html$/, '')]: 'done' };
  m2.models = { ...(m2.models || {}), [file.replace(/\.html$/, '')]: `${fuseModel} (fusion)` };
  m2.fusions = [...(m2.fusions || []), { file, picks, sources, note, at: new Date().toISOString() }];
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m2, null, 2) + '\n');
  if (capture) await captureVersions(dir, id, [file], m2.captures?.viewport || viewportFor(meta.task || '', config), log);
  log(`✓ ${file}`);
  return { id, file, dir: vdir };
}
