// Banque de design : ce que la recherche a trouvé de meilleur, gardé entre projets.
//
// La bibliothèque (library.js) range des familles et des propositions validées. La banque, elle, garde
// la matière brute de la recherche : des SITES et APPS scrapés (captures, typo, couleurs, mouvement,
// techniques mesurés) et des ÉLÉMENTS qu'on en a extraits (un composant, une mise en page, une
// micro-interaction, une échelle typo, une palette, un principe), chacun décrit avec ses mesures, la
// raison pour laquelle il marche et la façon de le transposer. Le goût reste propre à chaque projet ;
// la banque est partagée : un projet qui démarre profite de ce que les précédents ont trouvé.
//
// Emplacement : ~/.getdesign/bank (ou $GETDESIGN_HOME/bank)
//   bank.json            { sites: [...], items: [...] }
//   sites/<id>/          captures (hero.jpg, section-01.jpg, mobile.jpg…) et snapshot.json (relevé complet)
// Accès : CLI (getdesign scrape, getdesign bank …) et serveur MCP local (getdesign mcp).
import { existsSync, readFileSync, mkdirSync, writeFileSync, copyFileSync, rmSync, readdirSync, renameSync } from 'node:fs';
import { join, basename, dirname, extname } from 'node:path';
import { homedir } from 'node:os';
import { readJson } from './context.js';
import { readRefs, writeRefs, newId } from './importer.js';
import { scrapePage, describeSnapshot } from './scrape.js';
import { captureApp, appStoreId } from './appstore.js';

export const bankHome = () => join(process.env.GETDESIGN_HOME || join(homedir(), '.getdesign'), 'bank');
const bankFile = () => join(bankHome(), 'bank.json');
export const readBank = () => { const d = readJson(bankFile(), {}); return { sites: d.sites || [], items: d.items || [] }; };
function writeBank(d) { mkdirSync(bankHome(), { recursive: true }); writeFileSync(bankFile(), JSON.stringify(d, null, 2) + '\n'); }

/** Cercles de recherche : d'où vient la référence par rapport au produit. */
export const CIRCLES = {
  'hors-categorie': 'site ou app d\'un tout autre domaine, choisi pour une qualité qui sert le concept',
  produit: 'écran d\'app en production qui résout le même problème d\'interface',
  domaine: 'matière culturelle du sujet : typographie, objets, art, artisanat, archives',
  categorie: 'concurrent direct (à battre, rarement à suivre)',
  niveau: 'barre de qualité : app ou site d\'exécution exceptionnelle, quel que soit le domaine (fixe le niveau attendu, pas le style)',
};
export const ITEM_TYPES = ['component', 'layout', 'motion', 'interaction', 'typo', 'palette', 'texture', 'imagery', 'navigation', 'principle'];
const TYPE_LABEL = { component: 'composant', layout: 'mise en page', motion: 'mouvement', interaction: 'interaction', typo: 'typographie', palette: 'palette', texture: 'matière', imagery: 'image', navigation: 'navigation', principle: 'principe' };
// Type d'élément → type de référence du moodboard.
const KIND_OF = { component: 'component', layout: 'layout', motion: 'motion', interaction: 'interaction', typo: 'type', palette: 'color', texture: 'texture', imagery: 'imagery', navigation: 'navigation', principle: 'principle' };

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => [...new Set(norm(s).split(/[^a-z0-9#]+/).filter(w => w.length > 2).map(w => w.replace(/(es|s|x)$/, '')))];
const list = v => Array.isArray(v) ? v.map(String).map(s => s.trim()).filter(Boolean) : String(v || '').split(',').map(s => s.trim()).filter(Boolean);
export const siteSlug = url => { try { const u = new URL(url); return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60); } catch { return newId(); } };
const normUrl = u => String(u).replace(/#.*$/, '').replace(/\/+$/, '');

function findIn(arr, id, what) {
  const key = String(id || '').trim();
  const exact = arr.find(x => x.id === key);
  if (exact) return exact;
  const hits = arr.filter(x => x.id.startsWith(key));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `Id ambigu : ${hits.map(x => x.id).join(', ')}` : `${what} introuvable dans la banque : ${key}`);
}
export const findSite = (id, d = readBank()) => findIn(d.sites, id, 'Site');
export const findItem = (id, d = readBank()) => findIn(d.items, id, 'Élément');
/** Site ou élément, par id ou début d'id. */
export function findEntry(id, d = readBank()) {
  try { return { kind: 'item', entry: findItem(id, d) }; } catch {}
  return { kind: 'site', entry: findSite(id, d) };
}
export const shotPath = (siteId, file) => join(bankHome(), 'sites', siteId, basename(file || 'hero.jpg'));

/**
 * Scrape une page et la range dans la banque. Une URL déjà scrapée n'est pas refaite (force pour la rafraîchir).
 * @param {{why?: string, tags?: string[]|string, mood?: string[]|string, circle?: string, source?: string, force?: boolean, log?: Function}} opts
 */
export async function scrapeToBank(url, { why = '', tags, mood, circle, source = '', force = false, log = () => {} } = {}) {
  if (!/^https?:\/\//i.test(url)) throw new Error(`Lien http(s) attendu : ${url}`);
  if (circle && !CIRCLES[circle]) throw new Error(`Cercle inconnu : ${circle}. Cercles : ${Object.keys(CIRCLES).join(', ')}`);
  const d = readBank();
  const prev = d.sites.find(s => normUrl(s.url) === normUrl(url) || normUrl(s.finalUrl || '') === normUrl(url));
  if (prev && !force) { log(`• Déjà dans la banque : ${prev.id} (--force pour rescraper)`); return { site: prev, cached: true }; }
  const id = prev?.id || uniqueId(siteSlug(url), d.sites);
  const outDir = join(bankHome(), 'sites', id);
  if (prev) rmSync(outDir, { recursive: true, force: true });
  let snap;
  try { snap = await scrapePage(url, { outDir, log }); }
  catch (e) {
    rmSync(outDir, { recursive: true, force: true });
    if (e.kind === 'blocked') {
      // Gardé comme « rejeté » pour ne pas le retenter à chaque recherche (--force pour réessayer).
      const fresh = readBank();
      fresh.sites = [{ id, url, host: (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } })(), title: id, description: '', why: String(why || ''), circle: circle || '', tags: list(tags), mood: list(mood), source,
        fiche: '', shots: [], fonts: [], palette: [], techniques: [], verdict: 'reject', notes: `bloqué : ${e.message}`, projects: [], scrapedAt: new Date().toISOString() }, ...fresh.sites.filter(s => s.id !== id)];
      writeBank(fresh);
    }
    throw e;
  }
  writeFileSync(join(outDir, 'snapshot.json'), JSON.stringify(snap, null, 2) + '\n');
  const site = {
    id, url, ...(snap.url && normUrl(snap.url) !== normUrl(url) ? { finalUrl: snap.url } : {}), host: new URL(snap.url || url).hostname.replace(/^www\./, ''),
    title: snap.title || id, description: snap.description || '', why: String(why || prev?.why || ''),
    circle: circle || prev?.circle || '', tags: list(tags ?? prev?.tags), mood: list(mood ?? prev?.mood), source: source || prev?.source || '',
    fiche: describeSnapshot(snap), shots: snap.shots || [],
    fonts: (snap.typography?.families || []).map(f => f.family), palette: [...(snap.colors?.backgrounds || []).map(c => c.hex), ...(snap.colors?.accents || [])].slice(0, 8),
    techniques: snap.motion?.libraries || [], verdict: prev?.verdict || 'keep', score: prev?.score, notes: prev?.notes || '', projects: prev?.projects || [],
    scrapedAt: snap.scrapedAt,
  };
  const fresh = readBank();
  fresh.sites = [site, ...fresh.sites.filter(s => s.id !== id)];
  writeBank(fresh);
  return { site, cached: false };
}
/**
 * Range une app mobile dans la banque à partir de sa fiche App Store publique (lien, id ou nom) :
 * captures iPhone/iPad, couleurs mesurées, genre, note. Même forme qu'un site scrapé (kind: 'app').
 */
export async function appToBank(query, { why = '', tags, mood, circle, source = 'app store', country = 'us', force = false, log = () => {} } = {}) {
  if (circle && !CIRCLES[circle]) throw new Error(`Cercle inconnu : ${circle}. Cercles : ${Object.keys(CIRCLES).join(', ')}`);
  const d = readBank();
  const qid = appStoreId(query);
  const prev = d.sites.find(s => s.kind === 'app' && ((qid && s.appId === qid) || norm(s.title) === norm(query) || normUrl(s.url) === normUrl(query)));
  if (prev && !force) { log(`• Déjà dans la banque : ${prev.id} (--force pour rafraîchir)`); return { site: prev, cached: true }; }
  const tmp = join(bankHome(), 'sites', `_app-${Date.now().toString(36)}`);
  let r;
  try { r = await captureApp(query, { outDir: tmp, country, log }); }
  catch (e) { rmSync(tmp, { recursive: true, force: true }); throw e; }
  const id = prev?.id || uniqueId(`app-${norm(r.app.trackName).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}`, d.sites);
  const outDir = join(bankHome(), 'sites', id);
  rmSync(outDir, { recursive: true, force: true });
  renameSync(tmp, outDir);
  const site = {
    id, kind: 'app', appId: String(r.app.trackId), url: r.url, host: 'apps.apple.com', title: r.app.trackName, description: r.app.primaryGenreName || '',
    why: String(why || prev?.why || ''), circle: circle || prev?.circle || '', tags: list(tags ?? prev?.tags), mood: list(mood ?? prev?.mood), source: source || prev?.source || '',
    fiche: r.fiche, shots: r.shots.map(({ colors, ...s }) => s), fonts: [], palette: r.palette, techniques: [],
    verdict: prev?.verdict || 'keep', score: prev?.score, notes: prev?.notes || '', projects: prev?.projects || [], scrapedAt: new Date().toISOString(),
  };
  const fresh = readBank();
  fresh.sites = [site, ...fresh.sites.filter(s => s.id !== id)];
  writeBank(fresh);
  return { site, cached: false };
}

/**
 * Barre de niveau tirée de la banque : captures des sites et apps du cercle « niveau » (ou tagués niveau-waouuw),
 * les mieux notés d'abord, au format voulu (mobile pour une app, desktop pour un site).
 * @returns {{path:string, label:string}[]}
 */
export function bankLevelShots({ viewport = 'mobile', max = 2, exclude = [] } = {}) {
  const d = readBank();
  const isBar = s => s.verdict !== 'reject' && (s.circle === 'niveau' || (s.tags || []).includes('niveau-waouuw'));
  const out = [];
  for (const s of d.sites.filter(isBar).sort((a, b) => (b.score || 3) - (a.score || 3))) {
    if (out.length >= max) break;
    if (exclude.includes(s.id)) continue;
    const shot = (s.shots || []).find(x => (x.viewport || 'desktop') === viewport) || (viewport === 'mobile' ? null : s.shots?.[0]);
    if (!shot || !existsSync(shotPath(s.id, shot.file))) continue;
    out.push({ path: shotPath(s.id, shot.file), label: `${s.title} (barre de niveau${s.kind === 'app' ? ', app' : ''})`, id: s.id });
  }
  return out;
}
const uniqueId = (base, arr) => { let id = base || newId(); for (let n = 2; arr.some(x => x.id === id); n++) id = `${base}-${n}`; return id; };

/** Met à jour un site : pourquoi, tags, ambiance, cercle, note de qualité, verdict (keep / reject). */
export function updateSite(id, fields = {}) {
  const d = readBank();
  const s = findSite(id, d);
  if (fields.circle !== undefined && fields.circle && !CIRCLES[fields.circle]) throw new Error(`Cercle inconnu : ${fields.circle}`);
  for (const k of ['why', 'circle', 'notes', 'source', 'title']) if (fields[k] !== undefined) s[k] = String(fields[k]);
  for (const k of ['tags', 'mood']) if (fields[k] !== undefined) s[k] = list(fields[k]);
  if (fields.verdict !== undefined) { if (!['keep', 'reject'].includes(fields.verdict)) throw new Error('verdict : keep ou reject'); s.verdict = fields.verdict; }
  if (fields.score !== undefined) s.score = clampScore(fields.score);
  writeBank(d);
  return s;
}
const clampScore = v => { const n = Math.round(Number(v)); if (!(n >= 1 && n <= 5)) throw new Error('score : de 1 à 5'); return n; };

/** Retire un site (et ses éléments, et ses captures). Un site rejeté reste listé pour ne pas être rescrapé : préfère --verdict reject. */
export function removeEntry(id) {
  const d = readBank();
  const { kind, entry } = findEntry(id, d);
  if (kind === 'item') { d.items = d.items.filter(x => x !== entry); writeBank(d); return { kind, entry }; }
  d.sites = d.sites.filter(x => x !== entry);
  d.items = d.items.filter(x => x.site !== entry.id);
  writeBank(d);
  rmSync(join(bankHome(), 'sites', entry.id), { recursive: true, force: true });
  return { kind, entry };
}

/**
 * Ajoute un élément extrait d'un site : ce qu'on en garde, mesuré et transposable.
 * spec : quoi + mesures (tailles, espacements, durées, courbes, couleurs) ; why : pourquoi ça marche ;
 * transpose : comment le reprendre ailleurs SANS copier (principe, pas code).
 */
export function addItem({ site, type, name, spec, why = '', transpose = '', shot, tags, mood, screens, score } = {}) {
  const d = readBank();
  const s = findSite(site, d);
  if (!ITEM_TYPES.includes(type)) throw new Error(`Type inconnu : ${type}. Types : ${ITEM_TYPES.join(', ')}`);
  if (!name?.trim()) throw new Error('Donne un nom à l\'élément (--name).');
  if (!spec?.trim() || spec.trim().length < 25) throw new Error('Décris l\'élément avec ses mesures (--spec) : tailles, espacements, durées, courbes, couleurs. Une phrase vague ne sert à rien.');
  const file = shot ? basename(shot) : s.shots?.[0]?.file;
  if (file && !existsSync(shotPath(s.id, file))) throw new Error(`Capture introuvable pour ${s.id} : ${file}. Captures : ${(s.shots || []).map(x => x.file).join(', ')}`);
  const warnings = [];
  if (!/\d/.test(spec) && type !== 'principle') warnings.push('La description n\'a aucune mesure : ajoute tailles, durées ou valeurs, sinon les modèles en feront une version générique.');
  if (!transpose.trim()) warnings.push('Sans --transpose (comment le reprendre ailleurs), l\'élément sera difficile à réutiliser.');
  const item = {
    id: uniqueId(`${s.id.slice(0, 24).replace(/-$/, '')}-${norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)}`, d.items),
    type, name: name.trim(), site: s.id, shot: file || '', spec: spec.trim(), why: why.trim(), transpose: transpose.trim(),
    tags: list(tags), mood: list(mood), screens: list(screens), ...(score !== undefined ? { score: clampScore(score) } : {}), projects: [], addedAt: new Date().toISOString(),
  };
  d.items = [item, ...d.items];
  writeBank(d);
  return { item, warnings };
}

/**
 * Recherche dans la banque (éléments et sites). Les sites rejetés sont exclus.
 * @returns {{kind:'item'|'site', score:number, entry:object, site?:object}[]}
 */
export function searchBank(query = '', { type, circle, limit = 12, sitesOnly = false, itemsOnly = false } = {}) {
  const d = readBank();
  const q = words(query);
  const live = new Map(d.sites.filter(s => s.verdict !== 'reject').map(s => [s.id, s]));
  const hit = (text, w) => words(text).includes(w);
  const score = (fields) => q.length ? q.reduce((a, w) => a + fields.reduce((b, [txt, pts]) => b + (hit(txt, w) || (w.length > 4 && norm(txt).includes(w)) ? pts : 0), 0), 0) : 1;
  const out = [];
  if (!sitesOnly) for (const it of d.items) {
    const s = live.get(it.site);
    if (!s || (type && it.type !== type) || (circle && s.circle !== circle)) continue;
    const sc = score([[it.name, 4], [it.tags.join(' '), 3], [it.mood.join(' '), 3], [`${it.type} ${TYPE_LABEL[it.type]}`, 3], [it.screens.join(' '), 2], [`${it.spec} ${it.why} ${it.transpose}`, 1], [`${s.title} ${s.tags.join(' ')} ${s.mood.join(' ')}`, 1]]);
    if (sc > 0) out.push({ kind: 'item', score: sc + (it.score || 3) / 10, entry: it, site: s });
  }
  if (!itemsOnly && !type) for (const s of live.values()) {
    if (circle && s.circle !== circle) continue;
    const sc = score([[s.title, 3], [s.tags.join(' '), 3], [s.mood.join(' '), 3], [s.why, 2], [`${s.description} ${s.fiche}`, 1], [s.circle, 1]]);
    if (sc > 0) out.push({ kind: 'site', score: sc * 0.8 + (s.score || 3) / 10, entry: s });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function bankStats() {
  const d = readBank();
  const byType = {}, byCircle = {};
  for (const i of d.items) byType[i.type] = (byType[i.type] || 0) + 1;
  for (const s of d.sites) byCircle[s.circle || '?'] = (byCircle[s.circle || '?'] || 0) + 1;
  return { home: bankHome(), sites: d.sites.length, kept: d.sites.filter(s => s.verdict !== 'reject').length, items: d.items.length, byType, byCircle };
}

/** Texte d'un élément (pour le terminal, le MCP et les modèles). */
export function itemText(it, s = findSite(it.site)) {
  return [`[${it.id}] ${TYPE_LABEL[it.type] || it.type} · ${it.name} — ${s?.title || it.site}${s?.circle ? ` (${s.circle})` : ''}`,
    `  Quoi : ${it.spec}`, it.why && `  Pourquoi ça marche : ${it.why}`, it.transpose && `  Comment le transposer : ${it.transpose}`,
    (it.tags.length || it.mood.length) && `  Tags : ${[...it.tags, ...it.mood].join(', ')}`, it.shot && `  Capture : ${shotPath(it.site, it.shot)}`,
    it.projects?.length && `  Utilisé dans : ${it.projects.join(', ')}`].filter(Boolean).join('\n');
}
export function siteText(s, { full = false } = {}) {
  const items = readBank().items.filter(i => i.site === s.id);
  return [`[${s.id}] ${s.title}${s.circle ? ` · ${s.circle}` : ''}${s.verdict === 'reject' ? ' · REJETÉ' : ''}${s.score ? ` · ${s.score}/5` : ''} — ${s.url}`,
    s.why && `  Pourquoi : ${s.why}`, (s.tags.length || s.mood.length) && `  Tags : ${[...s.tags, ...s.mood].join(', ')}`,
    full ? s.fiche.split('\n').map(l => '  ' + l).join('\n') : `  ${s.fiche.split('\n').slice(0, 3).join('\n  ')}`,
    `  Captures : ${(s.shots || []).map(x => x.file).join(', ')} (dans ${join(bankHome(), 'sites', s.id)})`,
    items.length && `  Éléments extraits : ${items.map(i => `${i.id} (${TYPE_LABEL[i.type]})`).join(', ')}`].filter(Boolean).join('\n');
}

/**
 * Copie des éléments ou des sites de la banque dans le moodboard du projet : la recherche du projet
 * part de là (images, patterns mesurés). Marque l'usage dans la banque.
 * @param {string} dir dossier design/ du projet
 * @param {string[]} ids éléments ou sites
 * @param {{screen?: string, verdict?: 'keep'|'avoid'}} opts
 */
export function useInProject(dir, ids, { screen, verdict = 'keep' } = {}) {
  const d = readBank();
  const project = basename(dirname(dir));
  const refsData = readRefs(dir);
  const added = [];
  for (const raw of ids) {
    const { kind, entry } = findEntry(raw, d);
    const site = kind === 'item' ? d.sites.find(s => s.id === entry.site) : entry;
    if (refsData.refs.some(r => r.bank === entry.id)) continue;
    const id = newId();
    let image = '';
    const file = kind === 'item' ? entry.shot : site.shots?.[0]?.file;
    if (file && existsSync(shotPath(site.id, file))) {
      mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
      image = `images/${id}${extname(file) || '.jpg'}`;
      copyFileSync(shotPath(site.id, file), join(dir, 'moodboard', image));
    }
    const ref = kind === 'item' ? {
      id, title: `${entry.name} · ${site.title}`, url: site.finalUrl || site.url, kind: KIND_OF[entry.type] || 'component', product: site.title,
      ...(screen || entry.screens[0] ? { screen: screen || entry.screens[0] } : {}), verdict, circle: site.circle || '',
      patterns: [`${entry.spec}${entry.why ? ` → ${entry.why}` : ''}${entry.transpose ? ` → ${entry.transpose}` : ''}`], tags: [...entry.tags, ...entry.mood].slice(0, 8),
      ...(site.palette?.length ? { colors: site.palette.slice(0, 6).map((hex, i) => ({ hex, share: i ? 10 : 40 })) } : {}),
      bank: entry.id, image, source: 'banque', note: '', keep: '', avoid: '', addedAt: new Date().toISOString(),
    } : {
      id, title: site.title, url: site.finalUrl || site.url, kind: 'site', product: site.title, ...(screen ? { screen } : {}), verdict, circle: site.circle || '',
      patterns: site.fiche.split('\n').filter(l => /^(Typo|Échelle|Fonds|Techniques|Transitions|Effets)/.test(l)).slice(0, 5),
      note: site.why || '', tags: [...site.tags, ...site.mood].slice(0, 8), bank: site.id, image, source: 'banque', keep: '', avoid: '', addedAt: new Date().toISOString(),
      ...(site.palette?.length ? { colors: site.palette.slice(0, 6).map((hex, i) => ({ hex, share: i ? 10 : 40 })) } : {}),
    };
    refsData.refs = [ref, ...refsData.refs];
    if (!entry.projects?.includes(project)) entry.projects = [...(entry.projects || []), project];
    added.push(ref);
  }
  writeRefs(dir, refsData);
  writeBank(d);
  return added;
}

/** Images d'une entrée (pour le MCP) : base64 + type. */
export function entryImages(kind, entry, { max = 3 } = {}) {
  const site = kind === 'item' ? findSite(entry.site) : entry;
  const files = kind === 'item' ? [entry.shot].filter(Boolean) : (site.shots || []).map(s => s.file);
  return files.slice(0, max).map(f => shotPath(site.id, f)).filter(existsSync).map(p => ({ path: p, mime: /\.png$/i.test(p) ? 'image/png' : 'image/jpeg', data: readFileSync(p).toString('base64') }));
}

export const listSiteShots = id => { const p = join(bankHome(), 'sites', id); return existsSync(p) ? readdirSync(p).filter(f => /\.(jpe?g|png)$/i.test(f)) : []; };
