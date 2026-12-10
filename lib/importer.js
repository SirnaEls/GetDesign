// Import de références dans design/moodboard : une URL (Behance, Dribbble, Mobbin, Godly,
// n'importe quel site, ou une image directe) ou des captures locales.
// Récupère image, titre et couleurs dominantes, puis range tout dans moodboard/refs.json.
// Aucune dépendance : fetch natif, décodeur PNG maison, et outils système facultatifs
// (navigateur Chrome/Edge/Chromium pour les captures d'écran, sips ou ImageMagick pour les JPEG/WebP).
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync, rmSync, mkdtempSync } from 'node:fs';
import { join, extname, basename, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { readJson } from './context.js';
import { isPng, decodePng } from './png.js';
import { dominantColors, svgColors } from './palette.js';

export class ImportError extends Error {
  constructor(kind, message) { super(message); this.name = 'ImportError'; this.kind = kind; }
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 getdesign';
const MAX_IMAGE = 15_000_000;
const MAX_HTML = 3_000_000;
const IMG_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'image/svg+xml': '.svg', 'image/avif': '.avif' };
const LOCAL_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);

/* ---------- Plateformes ---------- */

// API fermées ou pages derrière connexion : on garde l'import manuel (capture + lien).
const CLOSED = [
  [/(^|\.)pinterest\.[a-z.]+$|(^|\.)pin\.it$/, 'Pinterest'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(x|twitter)\.com$/, 'X'],
  [/(^|\.)threads\.(net|com)$/, 'Threads'],
];
// Galeries où l'image de partage (og:image) EST la référence. Ailleurs, une capture de la page est plus parlante.
const GALLERIES = ['dribbble', 'behance', 'mobbin', 'godly', 'awwwards', 'land-book', 'savee', 'siteinspire', 'lapa', 'onepagelove', 'cosmos', 'are.na', 'httpster', 'minimal.gallery', 'saaspo', 'refero'];

const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function closedPlatform(url) {
  const h = hostOf(url);
  return CLOSED.find(([re]) => re.test(h))?.[1] || null;
}

export function guessSource(url = '') {
  const h = hostOf(url);
  if (!h) return '';
  for (const s of ['pinterest', 'behance', 'dribbble', 'mobbin', 'godly', 'awwwards', 'instagram', 'savee', 'land-book', 'siteinspire', 'figma', 'threads', 'lapa', 'refero', 'saaspo', 'cosmos']) if (h.includes(s)) return s;
  if (/^(x|twitter)\.com$/.test(h)) return 'x';
  return h;
}
const isGallery = url => { const h = hostOf(url); return GALLERIES.some(g => h.includes(g)); };

/* ---------- Métadonnées HTML ---------- */

const decodeEntities = s => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e]));

/**
 * Texte d'une page rendu sûr pour refs.json : espaces insécables et fins (U+00A0, U+202F…)
 * et caractères invisibles remplacés, blancs fusionnés. Sans ça, une IA qui édite refs.json
 * avec un remplacement exact ne retrouve pas « Apple Music » écrit avec un espace insécable.
 */
export function cleanText(s, { multiline = false } = {}) {
  const t = String(s ?? '')
    .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
  return (multiline ? t.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n') : t.replace(/\s+/g, ' ')).trim();
}

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

/** Titre, description, image, couleur de thème… depuis le <head> d'une page. */
export function parseMeta(html, pageUrl) {
  const head = String(html).slice(0, 400_000);
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const k = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (k && a.content && !(k in meta)) meta[k] = a.content.trim();
  }
  const links = [...head.matchAll(/<link\b[^>]*>/gi)].map(m => attrs(m[0]));
  const abs = u => { if (!u) return ''; try { return new URL(u, pageUrl).href; } catch { return ''; } };
  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const icon = links.find(l => /apple-touch-icon/i.test(l.rel || ''))?.href || links.find(l => /(^|\s)icon(\s|$)/i.test(l.rel || ''))?.href;
  return {
    title: cleanText(meta['og:title'] || meta['twitter:title'] || (titleTag ? decodeEntities(titleTag) : '')).slice(0, 200),
    description: cleanText(meta['og:description'] || meta['twitter:description'] || meta.description || '').slice(0, 500),
    image: abs(meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src'] || links.find(l => (l.rel || '').toLowerCase() === 'image_src')?.href),
    siteName: meta['og:site_name'] || '',
    themeColor: /^#[0-9a-f]{3,8}$/i.test(meta['theme-color'] || '') ? meta['theme-color'].toUpperCase() : '',
    icon: abs(icon),
  };
}

/* ---------- Réseau ---------- */

export async function download(url, { accept = '*/*', max = MAX_IMAGE, timeoutMs = 20_000 } = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { 'user-agent': UA, accept, 'accept-language': 'fr,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const why = e.name === 'TimeoutError' ? 'délai dépassé' : e.cause?.code || e.message;
    throw new ImportError('network', `Impossible de joindre ${hostOf(url)} (${why}).`);
  }
  if (!res.ok) throw new ImportError(res.status === 403 || res.status === 401 ? 'blocked' : 'http', `${hostOf(url)} a répondu ${res.status}${res.status === 403 ? ' (accès bloqué aux robots)' : res.status === 404 ? ' (page introuvable)' : ''}.`);
  const len = Number(res.headers.get('content-length'));
  if (len > max) throw new ImportError('too_big', `Fichier trop lourd (${Math.round(len / 1e6)} Mo).`);
  const chunks = []; let size = 0;
  for await (const c of res.body) { size += c.length; if (size > max) throw new ImportError('too_big', 'Fichier trop lourd.'); chunks.push(c); }
  return { buffer: Buffer.concat(chunks), type: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), finalUrl: res.url || url };
}

/* ---------- Images et couleurs ---------- */

export function sniffExt(buf, type = '', name = '') {
  if (isPng(buf)) return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return '.jpg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return '.webp';
  if (buf.toString('latin1', 0, 3) === 'GIF') return '.gif';
  if (buf.toString('latin1', 4, 12).startsWith('ftypavi')) return '.avif';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg/i.test(buf.toString('utf8', 0, 600))) return '.svg';
  if (type === 'local') return ''; // fichier local : on se fie au contenu, pas à l'extension
  return IMG_EXT[type] || (LOCAL_EXT.has(extname(name).toLowerCase()) ? extname(name).toLowerCase().replace('.jpeg', '.jpg') : '');
}

function which(cmd) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split(/\r?\n/)[0].trim() : '';
}

/** Convertit une image (JPEG, WebP…) en petit PNG avec un outil système, si disponible. */
function toSmallPng(file) {
  const dir = mkdtempSync(join(tmpdir(), 'getdesign-'));
  const out = join(dir, 'x.png');
  try {
    const tools = [];
    if (process.platform === 'darwin') tools.push(['sips', ['-s', 'format', 'png', '-Z', '320', file, '--out', out]]);
    if (which('magick')) tools.push(['magick', [file + '[0]', '-resize', '320x320>', 'png:' + out]]);
    else if (which('convert')) tools.push(['convert', [file + '[0]', '-resize', '320x320>', 'png:' + out]]);
    for (const [cmd, args] of tools) {
      const r = spawnSync(cmd, args, { stdio: 'ignore', timeout: 20_000 });
      if (r.status === 0 && existsSync(out)) return readFileSync(out);
    }
    return null;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Couleurs dominantes d'un fichier image. PNG et SVG : direct. Autres formats : via sips (macOS)
 * ou ImageMagick s'ils existent ; sinon null (le Studio les calcule dans le navigateur).
 */
export function extractColors(file) {
  const buf = readFileSync(file);
  const ext = sniffExt(buf, 'local');
  try {
    if (ext === '.svg') return svgColors(buf.toString('utf8'));
    const png = isPng(buf) ? buf : toSmallPng(file);
    if (!png) return null;
    return dominantColors(decodePng(png).data);
  } catch {
    const png = !isPng(buf) ? null : toSmallPng(file); // PNG entrelacé : on retente via l'outil système
    try { return png ? dominantColors(decodePng(png).data) : null; } catch { return null; }
  }
}

/* ---------- Capture d'écran (navigateur local, facultatif) ---------- */

export function findBrowser() {
  const env = process.env.GETDESIGN_BROWSER || process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  const candidates = {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Arc.app/Contents/MacOS/Arc'],
    win32: [`${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`],
  }[process.platform] || [];
  for (const c of candidates) if (c && existsSync(c)) return c;
  for (const c of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) { const p = which(c); if (p) return p; }
  return '';
}

/** Capture la page (1440×900) avec Chrome/Edge/Chromium en mode headless. */
export function captureScreenshot(url, out, { width = 1440, height = 900, timeoutMs = 45_000 } = {}) {
  const browser = findBrowser();
  if (!browser) return Promise.reject(new ImportError('no_browser', 'Aucun navigateur Chrome, Edge ou Chromium trouvé pour la capture (définis GETDESIGN_BROWSER si besoin).'));
  const profile = mkdtempSync(join(tmpdir(), 'getdesign-chrome-'));
  const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`, `--window-size=${width},${height}`, '--virtual-time-budget=8000', `--screenshot=${out}`, url];
  if (process.platform === 'linux' && process.getuid?.() === 0) args.unshift('--no-sandbox');
  return new Promise((ok, ko) => {
    const p = spawn(browser, args, { stdio: 'ignore' });
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', e => { clearTimeout(t); ko(new ImportError('no_browser', `Navigateur introuvable : ${e.message}`)); });
    p.on('exit', () => {
      clearTimeout(t);
      rmSync(profile, { recursive: true, force: true });
      if (existsSync(out) && statSync(out).size > 0) ok(out);
      else ko(new ImportError('capture', `La capture de ${hostOf(url)} a échoué.`));
    });
  });
}

/* ---------- Moodboard ---------- */

const refsPath = dir => join(dir, 'moodboard', 'refs.json');
export const readRefs = dir => readJson(refsPath(dir), { refs: [] });
export function writeRefs(dir, d) {
  mkdirSync(join(dir, 'moodboard'), { recursive: true });
  writeFileSync(refsPath(dir), JSON.stringify(d, null, 2) + '\n');
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Ajoute une référence en tête du moodboard (lecture et écriture synchrones : pas de course). */
const LINE_FIELDS = ['title', 'description', 'siteName', 'url'];
const NOTE_FIELDS = ['note', 'keep', 'avoid'];
// Champs de recherche : type de référence, écran du parcours, app d'origine, verdict, patterns extraits.
export const KINDS = ['screen', 'flow', 'component', 'navigation', 'layout', 'motion', 'interaction', 'type', 'color', 'imagery', 'texture', 'principle', 'site', 'brand', 'marketing'];
export const RESEARCH_FIELDS = ['kind', 'screen', 'product', 'verdict', 'patterns', 'circle'];
export const REF_CIRCLES = ['hors-categorie', 'produit', 'domaine', 'categorie', 'niveau'];
export function checkResearchFields(f) {
  if (f.kind !== undefined && f.kind !== '' && !KINDS.includes(f.kind)) throw new ImportError('invalid', `Type inconnu : ${f.kind}. Types possibles : ${KINDS.join(', ')}.`);
  if (f.circle !== undefined && f.circle !== '' && !REF_CIRCLES.includes(f.circle)) throw new ImportError('invalid', `Cercle inconnu : ${f.circle}. Cercles possibles : ${REF_CIRCLES.join(', ')}.`);
  if (f.verdict !== undefined && !['keep', 'avoid', ''].includes(f.verdict)) throw new ImportError('invalid', `Verdict inconnu : ${f.verdict} (keep ou avoid).`);
}
const cleanFields = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k,
  (k === 'patterns' || k === 'addPatterns') && Array.isArray(v) ? v.map(t => cleanText(t, { multiline: true })).filter(Boolean)
  : typeof v === 'string' && ['screen', 'product', 'kind', 'verdict', 'circle'].includes(k) ? cleanText(v)
  : typeof v === 'string' && LINE_FIELDS.includes(k) ? cleanText(v)
    : typeof v === 'string' && NOTE_FIELDS.includes(k) ? cleanText(v, { multiline: true })
      : k === 'tags' && Array.isArray(v) ? v.map(t => cleanText(t)).filter(Boolean) : v]));

export function addRef(dir, fields) {
  checkResearchFields(fields);
  fields = cleanFields(fields);
  const d = readRefs(dir);
  const ref = {
    id: fields.id || newId(), title: '', url: '', source: guessSource(fields.url), note: '', keep: '', avoid: '', tags: [],
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined && v !== null && v !== '')),
    addedAt: new Date().toISOString(),
  };
  d.refs = [ref, ...(d.refs || [])];
  writeRefs(dir, d);
  return ref;
}

/** Retrouve une référence par id exact ou par début d'id non ambigu. */
export function findRef(refs, id) {
  const key = String(id || '').trim();
  if (!key) throw new ImportError('invalid', 'Donne l\'id de la référence (voir getdesign refs).');
  const exact = refs.find(r => r.id === key);
  if (exact) return exact;
  const hits = refs.filter(r => r.id?.startsWith(key));
  if (hits.length === 1) return hits[0];
  if (hits.length) throw new ImportError('not_found', `Id ambigu : ${key} (${hits.map(r => r.id).join(', ')}).`);
  // Id mal recopié (une ou deux lettres fausses) : on propose le plus proche.
  const near = refs.map(r => ({ r, d: distance(key, r.id || '') })).filter(x => x.d <= 3).sort((a, b) => a.d - b.d)[0]?.r;
  throw new ImportError('not_found', `Référence introuvable : ${key}.${near ? ` Tu voulais dire ${near.id} (${near.title || near.url}) ?` : ''} Liste les ids avec getdesign refs.`);
}

/** Distance d'édition (Levenshtein), pour suggérer un id proche. */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** Met à jour les champs éditables d'une référence (note, keep, avoid, tags, title, url). */
export function updateRef(dir, id, fields) {
  checkResearchFields(fields);
  const d = readRefs(dir);
  const r = findRef(d.refs || [], id);
  const f = cleanFields(fields);
  for (const k of ['title', 'url', 'note', 'keep', 'avoid', 'tags', 'source', ...RESEARCH_FIELDS]) if (f[k] !== undefined) r[k] = f[k];
  if (f.addPatterns?.length) r.patterns = [...(r.patterns || []), ...f.addPatterns];
  if (f.url !== undefined && f.source === undefined) r.source = guessSource(f.url);
  if (fields.colors !== undefined) r.colors = fields.colors;
  writeRefs(dir, d);
  return r;
}

/** Retire une référence du moodboard et supprime son image. */
export function removeRef(dir, id) {
  const d = readRefs(dir);
  const r = findRef(d.refs || [], id);
  d.refs = d.refs.filter(x => x !== r);
  writeRefs(dir, d);
  const img = r.image && resolve(dir, 'moodboard', r.image);
  if (img && img.startsWith(resolve(dir, 'moodboard', 'images')) && existsSync(img)) rmSync(img, { force: true });
  return r;
}

function saveImage(dir, id, buf, ext) {
  mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
  const name = `${id}${ext}`;
  const p = join(dir, 'moodboard', 'images', name);
  writeFileSync(p, buf);
  return { rel: `images/${name}`, path: p };
}

const pick = r => Object.fromEntries([...RESEARCH_FIELDS, 'keep', 'avoid'].filter(k => r[k] !== undefined).map(k => [k, r[k]]));
const normUrl = u => u.replace(/#.*$/, '').replace(/\/+$/, '');

/**
 * Importe une URL dans le moodboard.
 * @param {{capture?: 'auto'|boolean, title?: string, note?: string, tags?: string[], force?: boolean}} opts
 *   capture 'auto' : capture d'écran pour un site quelconque (si un navigateur est dispo), image de partage pour les galeries.
 * @returns {Promise<{ref: object, warnings: string[]}>}
 */
export async function importUrl(dir, rawUrl, { capture = 'auto', title, note, tags, force = false, ...research } = {}) {
  checkResearchFields(research);
  let url;
  try { url = new URL(String(rawUrl).trim()); } catch { throw new ImportError('invalid', `Lien invalide : ${rawUrl}`); }
  if (!/^https?:$/.test(url.protocol)) throw new ImportError('invalid', 'Seuls les liens http(s) sont acceptés.');
  url = url.href;
  const closed = closedPlatform(url);
  if (closed) throw new ImportError('closed', `${closed} n'a pas d'API ouverte : fais une capture d'écran et importe-la avec ce lien comme source (Studio : colle le lien puis la capture ; CLI : getdesign import capture.png --url ${url}).`);
  if (!force) {
    const dup = (readRefs(dir).refs || []).find(r => r.url && normUrl(r.url) === normUrl(url));
    if (dup) return { ref: dup, warnings: ['Déjà dans le moodboard.'], duplicate: true };
  }

  const id = newId();
  const warnings = [];
  let page = { title: '', description: '', image: '', siteName: '', themeColor: '' };
  let img = null, via = 'lien', pageError = null;

  // 1. La page (ou l'image directe)
  try {
    const r = await download(url, { accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.5', max: MAX_HTML * 5 });
    const ext = r.type.startsWith('image/') || !r.type ? sniffExt(r.buffer, r.type) : '';
    if (ext) { img = { buf: r.buffer, ext }; via = 'image'; }
    else if (/html|xml/.test(r.type) || !r.type) page = parseMeta(r.buffer.subarray(0, MAX_HTML).toString('utf8'), r.finalUrl);
  } catch (e) { pageError = e; }

  // 2. Capture d'écran ou image de partage
  const wantCapture = !img && (capture === true || (capture === 'auto' && (!isGallery(url) || !page.image)));
  if (wantCapture && (capture === true || findBrowser())) {
    try {
      const tmp = join(mkdtempSync(join(tmpdir(), 'getdesign-shot-')), 'shot.png');
      await captureScreenshot(url, tmp);
      img = { buf: readFileSync(tmp), ext: '.png' }; via = 'capture';
      rmSync(tmp, { force: true });
    } catch (e) { warnings.push(e.message); }
  }
  if (!img && page.image) {
    try {
      const r = await download(page.image, { accept: 'image/avif,image/webp,image/png,image/jpeg,image/*' });
      const ext = sniffExt(r.buffer, r.type, page.image);
      if (ext) { img = { buf: r.buffer, ext }; via = 'og:image'; } else warnings.push("L'image de partage n'est pas une image lisible.");
    } catch (e) { warnings.push(`Image de partage non récupérée : ${e.message}`); }
  }
  if (pageError && !img) {
    throw new ImportError(pageError.kind, `${pageError.message} Fais une capture d'écran et importe-la avec ce lien comme source.`);
  }
  if (pageError) warnings.push(pageError.message);
  if (!img) warnings.push("Aucune image trouvée : ajoute une capture d'écran à cette référence.");

  let image, colors;
  if (img) {
    const saved = saveImage(dir, id, img.buf, img.ext);
    image = saved.rel;
    colors = extractColors(saved.path) || undefined;
  }
  const ref = addRef(dir, {
    id, url, title: title || page.title || hostOf(url), description: page.description, image, colors,
    themeColor: page.themeColor, siteName: page.siteName, via, note, tags: tags?.length ? tags : undefined, ...pick(research),
  });
  return { ref, warnings };
}

/**
 * Importe une capture ou une image locale (copiée dans moodboard/images).
 * @param {{url?: string, title?: string, note?: string, tags?: string[]}} opts url : lien source (ex : l'épingle Pinterest)
 */
export function importFile(dir, file, { url, title, note, tags, ...research } = {}) {
  const p = resolve(file);
  if (!existsSync(p) || !statSync(p).isFile()) throw new ImportError('invalid', `Fichier introuvable : ${file}`);
  if (statSync(p).size > MAX_IMAGE) throw new ImportError('too_big', `Fichier trop lourd : ${file}`);
  const buf = readFileSync(p);
  const ext = sniffExt(buf, 'local');
  if (!ext) throw new ImportError('invalid', `Format non pris en charge : ${basename(p)} (PNG, JPG, WebP, GIF, SVG, AVIF).`);
  const id = newId();
  mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
  const dest = join(dir, 'moodboard', 'images', id + ext);
  copyFileSync(p, dest);
  const ref = addRef(dir, {
    id, url, title: title || basename(p, extname(p)), image: `images/${id}${ext}`, colors: extractColors(dest) || undefined,
    via: 'fichier', note, tags: tags?.length ? tags : undefined, ...pick(research),
  });
  return { ref, warnings: ref.colors ? [] : ['Couleurs calculées à la prochaine ouverture du Studio.'] };
}
