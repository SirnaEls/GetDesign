// Outils de savoir-faire pour le MCP getdesign : de vraies ressources au lieu de valeurs inventées.
//   fontsSearch   catalogue Google Fonts (public, sans clé), mis en cache 7 jours dans ~/.getdesign/cache
//   iconsSearch   Iconify (public, sans clé) : icônes SVG réelles, par jeu cohérent
//   imagesSearch  Openverse (sans clé) ou Unsplash si UNSPLASH_ACCESS_KEY est défini
//   colorCheck    calcul local : OKLCH, contraste WCAG et APCA, rampe, déclinaison sombre
// Les URL de base se surchargent par variables d'environnement (tests, miroirs).
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { download } from './importer.js';

const env = (k, d) => process.env[k] || d;
const FONTS_URL = () => env('GETDESIGN_FONTS_URL', 'https://fonts.google.com/metadata/fonts');
const ICONIFY_URL = () => env('GETDESIGN_ICONIFY_URL', 'https://api.iconify.design');
const OPENVERSE_URL = () => env('GETDESIGN_OPENVERSE_URL', 'https://api.openverse.org');
const UNSPLASH_URL = () => env('GETDESIGN_UNSPLASH_URL', 'https://api.unsplash.com');
const cacheDir = () => join(process.env.GETDESIGN_HOME || join(homedir(), '.getdesign'), 'cache');
const WEEK = 7 * 24 * 3600 * 1000;

async function getJson(url, { headers } = {}) {
  if (headers) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) }).catch(e => { throw new Error(`Impossible de joindre ${new URL(url).host} (${e.cause?.code || e.message}).`); });
    if (!res.ok) throw new Error(`${new URL(url).host} a répondu ${res.status}.`);
    return res.json();
  }
  const { buffer } = await download(url, { accept: 'application/json', max: 40e6 });
  return JSON.parse(buffer.toString('utf8').replace(/^\)\]\}'\s*/, ''));
}

/* ---------- Savoir-faire : fichiers du skill design-savoir-faire ---------- */

const KNOWHOW_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'template', 'skills', 'design-savoir-faire');
export const KNOWHOW_TOPICS = ['typographie', 'couleur', 'mise-en-page', 'mouvement', 'images', 'mobile', 'finitions', 'css-moderne', 'anti-slop', 'niveau-produit'];

/** Texte d'un fichier de savoir-faire (sans le titre), pour l'injecter dans un prompt. '' si absent. */
export function knowhow(topic) {
  const p = join(KNOWHOW_DIR, `${topic}.md`);
  return existsSync(p) ? readFileSync(p, 'utf8').trim() : '';
}

/* ---------- Fontes ---------- */

const OVERUSED = /^(inter|roboto|open sans|poppins|montserrat|lato|arial|helvetica|nunito|raleway|source sans 3|noto sans)$/i;
const CATS = { serif: 'Serif', sans: 'Sans Serif', 'sans-serif': 'Sans Serif', display: 'Display', handwriting: 'Handwriting', mono: 'Monospace', monospace: 'Monospace' };

export async function loadFontCatalogue({ fresh = false } = {}) {
  const p = join(cacheDir(), 'google-fonts.json');
  if (!fresh && existsSync(p) && Date.now() - statSync(p).mtimeMs < WEEK) {
    try { return JSON.parse(readFileSync(p, 'utf8')); } catch {}
  }
  const j = await getJson(FONTS_URL());
  const list = (j.familyMetadataList || []).map(f => ({
    family: f.family, category: f.category, subsets: (f.subsets || []).filter(s => s !== 'menu'),
    axes: (f.axes || []).map(a => ({ tag: a.tag, min: a.min, max: a.max })),
    weights: Object.keys(f.fonts || {}).filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b),
    italic: Object.keys(f.fonts || {}).some(k => k.endsWith('i')),
    popularity: f.popularity, designers: f.designers || [], classifications: f.classifications || [], stroke: f.stroke || '',
  }));
  mkdirSync(cacheDir(), { recursive: true });
  writeFileSync(p, JSON.stringify(list));
  return list;
}

/** URL css2 Google Fonts : axes triés (minuscules d'abord), sinon graisses statiques. */
export function fontCssUrl(f) {
  const name = encodeURIComponent(f.family).replace(/%20/g, '+');
  const axes = (f.axes || []).filter(a => a.tag !== 'ital');
  if (axes.length) {
    const sorted = [...axes].sort((a, b) => {
      const la = a.tag === a.tag.toLowerCase(), lb = b.tag === b.tag.toLowerCase();
      return la !== lb ? (la ? -1 : 1) : a.tag < b.tag ? -1 : 1;
    });
    return `https://fonts.googleapis.com/css2?family=${name}:${sorted.map(a => a.tag).join(',')}@${sorted.map(a => `${a.min}..${a.max}`).join(',')}&display=swap`;
  }
  const w = f.weights?.length ? f.weights : [400];
  return `https://fonts.googleapis.com/css2?family=${name}:wght@${w.join(';')}&display=swap`;
}

export function filterFonts(list, { query = '', category, script, variable, axis, fresh = false, limit = 12 } = {}) {
  const q = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const cat = category && (CATS[String(category).toLowerCase()] || category);
  const axisTags = [].concat(axis || []).filter(Boolean);
  return list
    .filter(f => !cat || f.category === cat)
    .filter(f => !script || f.subsets.includes(String(script).toLowerCase()))
    .filter(f => !variable || f.axes.length)
    .filter(f => axisTags.every(t => f.axes.some(a => a.tag === t)))
    .filter(f => !fresh || (!OVERUSED.test(f.family) && (f.popularity ?? 999) > 60))
    .filter(f => !q.length || q.every(w => `${f.family} ${f.classifications.join(' ')} ${f.stroke} ${f.designers.join(' ')}`.toLowerCase().includes(w)))
    .sort((a, b) => (a.popularity ?? 9e9) - (b.popularity ?? 9e9))
    .slice(0, Math.max(1, Math.min(40, Number(limit) || 12)));
}

export function fontText(f) {
  const axes = f.axes.length ? f.axes.map(a => `${a.tag} ${a.min}–${a.max}`).join(', ') : `graisses ${f.weights.join(', ') || '400'}`;
  return `• ${f.family} (${f.category}${f.popularity ? `, popularité n° ${f.popularity}` : ''}${OVERUSED.test(f.family) ? ', très vue : à justifier' : ''})\n  ${axes}${f.italic ? ', italique' : ''} · écritures : ${f.subsets.join(', ')}${f.designers.length ? ` · ${f.designers.slice(0, 2).join(', ')}` : ''}\n  <link href="${fontCssUrl(f)}" rel="stylesheet">`;
}

export async function fontsSearch(a = {}) {
  const list = await loadFontCatalogue();
  const found = filterFonts(list, a);
  if (!found.length) return `Aucune fonte pour ces critères (${list.length} familles au catalogue). Élargis : retire une contrainte ou change de catégorie.`;
  return `${found.length} fonte(s) réelles (Google Fonts). Choisis selon le sujet et la lecture, pas la popularité ; vérifie le rendu sur la capture.\n\n${found.map(fontText).join('\n')}`;
}

/* ---------- Icônes ---------- */

export async function iconsSearch({ query, prefix, limit = 24, svg = 6 } = {}) {
  if (!query) throw new Error('query requis (ex : « play », « bookmark », « moon »).');
  const u = new URL('/search', ICONIFY_URL());
  u.searchParams.set('query', query); u.searchParams.set('limit', String(Math.max(32, Math.min(96, Number(limit) || 24))));
  if (prefix) u.searchParams.set('prefixes', prefix);
  const j = await getJson(u.href);
  const icons = (j.icons || []).slice(0, Number(limit) || 24);
  if (!icons.length) return `Aucune icône pour « ${query} »${prefix ? ` dans ${prefix}` : ''}. Essaie un mot anglais ou un synonyme.`;
  const bySet = {};
  for (const id of icons) (bySet[id.split(':')[0]] ??= []).push(id);
  const names = Object.entries(bySet).map(([s, ids]) => `- ${s}${j.collections?.[s]?.name ? ` (${j.collections[s].name})` : ''} : ${ids.map(i => i.split(':')[1]).join(', ')}`).join('\n');
  const svgs = [];
  for (const id of icons.slice(0, Math.max(0, Math.min(12, Number.isFinite(Number(svg)) ? Number(svg) : 6)))) {
    const [s, n] = id.split(':');
    try { const { buffer } = await download(`${ICONIFY_URL()}/${s}/${n}.svg`, { accept: 'image/svg+xml', max: 200_000 }); svgs.push(`${id}\n${buffer.toString('utf8')}`); } catch {}
  }
  return `Icônes trouvées (Iconify), par jeu. Garde UN jeu pour tout l'écran (même trait, même style) et un trait accordé à la graisse du texte.\n${names}\n\nSVG (colle-les en ligne, couleur via currentColor) :\n\n${svgs.join('\n\n')}\n\nAutre icône d'un jeu : ${ICONIFY_URL()}/<jeu>/<nom>.svg`;
}

/* ---------- Images ---------- */

export async function imagesSearch({ query, orientation, limit = 8, key } = {}) {
  if (!query) throw new Error('query requis (décris le sujet et la lumière, en anglais de préférence).');
  const n = Math.max(1, Math.min(20, Number(limit) || 8));
  let items = [], source;
  if (key) {
    source = 'Unsplash';
    const u = new URL('/search/photos', UNSPLASH_URL());
    u.searchParams.set('query', query); u.searchParams.set('per_page', String(n));
    if (orientation) u.searchParams.set('orientation', { portrait: 'portrait', paysage: 'landscape', landscape: 'landscape', carre: 'squarish', square: 'squarish' }[orientation] || orientation);
    const j = await getJson(u.href, { headers: { authorization: `Client-ID ${key}`, 'accept-version': 'v1' } });
    items = (j.results || []).map(r => ({ url: r.urls?.regular, thumb: r.urls?.small, w: r.width, h: r.height, title: r.alt_description || r.description || '', credit: `${r.user?.name || 'inconnu'} / Unsplash`, license: 'Licence Unsplash', page: r.links?.html }));
  } else {
    source = 'Openverse';
    const u = new URL('/v1/images/', OPENVERSE_URL());
    u.searchParams.set('q', query); u.searchParams.set('page_size', String(n)); u.searchParams.set('license_type', 'commercial');
    if (orientation) u.searchParams.set('aspect_ratio', { portrait: 'tall', paysage: 'wide', landscape: 'wide', carre: 'square', square: 'square' }[orientation] || orientation);
    const j = await getJson(u.href);
    items = (j.results || []).map(r => ({ url: r.url, thumb: r.thumbnail, w: r.width, h: r.height, title: r.title || '', credit: r.creator || 'inconnu', license: `CC ${String(r.license || '').toUpperCase()} ${r.license_version || ''}`.trim(), page: r.foreign_landing_url }));
  }
  if (!items.length) return `Aucune image ${source} pour « ${query} ». Décris plutôt la lumière, la matière, le cadrage.`;
  return `${items.length} image(s) ${source}. Choisis-les pour leur cohérence entre elles (lumière, cadrage, traitement), pas une par une. Pour les utiliser dans une maquette : getdesign assets add <url> --role "…" --credit "…".${key ? '' : '\nPour Unsplash (souvent plus beau) : UNSPLASH_ACCESS_KEY dans .env (clé gratuite).'}\n\n${items.map((x, i) => `${i + 1}. ${x.title || 'sans titre'}${x.w ? ` (${x.w}×${x.h})` : ''}\n   ${x.url}\n   © ${x.credit} · ${x.license}${x.page ? ` · ${x.page}` : ''}`).join('\n')}`;
}

/* ---------- Couleur ---------- */

const clamp01 = x => Math.max(0, Math.min(1, x));
const toLin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const toGam = c => c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

/** Lit #rgb, #rrggbb, rgb(r g b) / rgb(r,g,b), oklch(L C H) avec L en % ou 0-1. Renvoie [r,g,b] en 0-1. */
export function parseColor(s) {
  const t = String(s).trim().toLowerCase();
  let m = t.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }
  m = t.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  if (m) return [m[1], m[2], m[3]].map(x => clamp01(Number(x) / 255));
  m = t.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/);
  if (m) return oklchToRgb([m[2] ? Number(m[1]) / 100 : Number(m[1]), Number(m[3]), Number(m[4])]);
  throw new Error(`Couleur illisible : ${s} (formats : #hex, rgb(), oklch()).`);
}

export function rgbToOklch([r, g, b]) {
  const [R, G, B] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.hypot(A, Bb);
  const H = C < 1e-4 ? 0 : (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360;
  return [L, C, H];
}

function oklchRaw([L, C, H]) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}

/** OKLCH → sRGB 0-1, en réduisant le chroma jusqu'à rentrer dans le gamut sRGB. */
export function oklchToRgb([L, C, H]) {
  let c = C, lin = oklchRaw([L, c, H]);
  while (c > 0 && lin.some(v => v < -1e-4 || v > 1 + 1e-4)) { c = Math.max(0, c - 0.002); lin = oklchRaw([L, c, H]); }
  return lin.map(v => clamp01(toGam(clamp01(v))));
}

export const toHex = rgb => '#' + rgb.map(v => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const fmtOklch = ([L, C, H]) => `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(0)})`;

export function wcagRatio(fg, bg) {
  const Y = c => { const [r, g, b] = c.map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const [a, b] = [Y(fg), Y(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** APCA Lc (0.0.98G-4g), signe : positif = texte sombre sur fond clair. */
export function apcaLc(fg, bg) {
  const Y = ([r, g, b]) => { let y = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.0721750 * b ** 2.4; return y < 0.022 ? y + (0.022 - y) ** 1.414 : y; };
  const yt = Y(fg), yb = Y(bg);
  if (Math.abs(yb - yt) < 0.0005) return 0;
  if (yb > yt) { const s = (yb ** 0.56 - yt ** 0.57) * 1.14; return s < 0.1 ? 0 : (s - 0.027) * 100; }
  const s = (yb ** 0.65 - yt ** 0.62) * 1.14; return s > -0.1 ? 0 : (s + 0.027) * 100;
}

const verdict = (ratio, lc) => `${ratio.toFixed(2)}:1 ${ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA grand texte / UI seulement' : 'insuffisant'} · APCA Lc ${Math.abs(lc).toFixed(0)} ${Math.abs(lc) >= 75 ? '(corps ok)' : Math.abs(lc) >= 60 ? '(texte secondaire)' : Math.abs(lc) >= 45 ? '(grands titres seulement)' : '(trop faible pour du texte)'}`;

/** Rampe 50…950 à teinte constante, chroma réduit aux extrêmes. */
export function ramp(base) {
  const [Lb, Cb, H] = rgbToOklch(parseColor(base));
  const steps = { 50: .975, 100: .94, 200: .88, 300: .8, 400: .71, 500: .62, 600: .53, 700: .45, 800: .37, 900: .29, 950: .21 };
  const shape = L => 0.3 + 0.7 * Math.sin(Math.PI * Math.min(.98, Math.max(.02, L)));
  return Object.entries(steps).map(([k, L]) => {
    const rgb = oklchToRgb([L, Cb * shape(L) / shape(Lb), H]);
    return { step: k, hex: toHex(rgb), oklch: fmtOklch(rgbToOklch(rgb)), onWhite: wcagRatio(rgb, [1, 1, 1]), onBlack: wcagRatio(rgb, [0, 0, 0]) };
  });
}

/** Proposition de pendant sombre : fond clair → sombre teinté, texte sombre → clair, accent un peu plus clair et moins saturé. */
export function darkVariant(color) {
  const [L, C, H] = rgbToOklch(parseColor(color));
  const next = L > 0.85 ? [0.17, Math.min(C, 0.02), H] : L < 0.35 ? [0.92, Math.min(C, 0.02), H] : [Math.min(0.8, L + 0.08), C * 0.85, H];
  return toHex(oklchToRgb(next));
}

export function colorCheck({ pairs = [], ramp: base, dark = [] } = {}) {
  const out = [];
  for (const p of [].concat(pairs)) {
    const [fg, bg] = Array.isArray(p) ? p : String(p).split(/\s*(?:\/| sur | on |,)\s*/);
    const f = parseColor(fg), b = parseColor(bg);
    out.push(`${fg} sur ${bg} : ${verdict(wcagRatio(f, b), apcaLc(f, b))}`);
  }
  for (const c of [].concat(dark)) out.push(`Sombre pour ${c} : ${darkVariant(c)} (${fmtOklch(rgbToOklch(parseColor(darkVariant(c))))}) : à vérifier dans son contexte`);
  if (base) {
    out.push(`Rampe de ${base} (${fmtOklch(rgbToOklch(parseColor(base)))}) :`);
    for (const r of ramp(base)) out.push(`  ${r.step.padStart(3)}  ${r.hex}  ${r.oklch}  sur blanc ${r.onWhite.toFixed(1)}:1 · sur noir ${r.onBlack.toFixed(1)}:1`);
  }
  if (!out.length) throw new Error('Donne pairs (["#1a1a1a sur #f7f3ea"]), ramp ("#c2410c") ou dark (["#f7f3ea"]).');
  return out.join('\n');
}

/* ---------- Choisir le savoir-faire à charger ---------- */

const TOPIC_WORDS = {
  typographie: /typo|police|fonte|font|titre|lettr|interlign|approche|arabe|rtl|serif|graisse/i,
  couleur: /couleur|palette|contraste|sombre|clair|teinte|accent|terne|fade|satur/i,
  'mise-en-page': /grille|espac|densit|hi[ée]rarchie|mise en page|layout|composition|alignement|rythme|marge|cartes?\b/i,
  mouvement: /anim|transition|mouvement|entr[ée]e|courbe|easing|chor[ée]graph|scroll|moment signature/i,
  images: /image|photo|illustr|visuel|recadr|pochette|portrait/i,
  mobile: /mobile|geste|swipe|feuille|sheet|pouce|onglet|tap|toucher|micro-interaction/i,
  finitions: /finition|d[ée]tail|ombre|focus|[ée]tat|bordure|filet|premium|soign/i,
};

/** Domaines de savoir-faire évoqués par un texte (retour, écarts du critique), dans l'ordre du pack. */
export function pickTopics(text = '', { max = 2 } = {}) {
  const explicit = String(text).match(/Domaines à travailler\s*:\s*([^\n]+)/i)?.[1].split(/[,;]\s*/).map(x => x.trim().toLowerCase()).filter(x => KNOWHOW_TOPICS.includes(x));
  if (explicit?.length) return explicit.slice(0, max);
  return Object.entries(TOPIC_WORDS).filter(([, re]) => re.test(text)).map(([k]) => k).slice(0, max);
}

/** Bloc de prompt avec les fichiers de savoir-faire demandés (sans doublon, topics inconnus ignorés). */
export function knowhowBrief(topics = [], { title = 'Savoir-faire de métier (principes et mesures, pas un style : ta lecture prime)' } = {}) {
  const parts = [...new Set(topics)].filter(t => KNOWHOW_TOPICS.includes(t)).map(knowhow).filter(Boolean);
  return parts.length ? `\n\n# ${title}\n\n${parts.join('\n\n---\n\n')}` : '';
}
