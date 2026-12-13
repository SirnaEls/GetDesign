// getdesign lint : la règle « tout passe par les tokens » devient vérifiable.
// Relève dans un HTML ou un CSS chaque couleur, police, rayon et espacement qui n'existe pas dans tokens.json
// (thèmes compris), avec la ligne et le token le plus proche. Signale aussi les règles CSS en double qui se
// contredisent et le tic des étiquettes entre crochets (« [ LECTURE ] »).
import { archetypeLint } from './archetype.js';
import { readFileSync } from 'node:fs';
import { flatten, resolveAliases, cssVarName } from './tokens.js';

const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff', gray: '#808080', grey: '#808080', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gold: '#ffd700', silver: '#c0c0c0', navy: '#000080', teal: '#008080', crimson: '#dc143c', beige: '#f5f5dc', ivory: '#fffff0' };
const GENERIC_FONTS = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|ui-monospace|ui-rounded|math|emoji|fangsong|-apple-system|blinkmacsystemfont|inherit|initial|unset|revert|var\(.*)$/i;

/** Couleur CSS → [r, g, b] (ou null si ce n'est pas une couleur littérale). */
export function parseColor(v) {
  const s = String(v).trim().toLowerCase();
  if (NAMED[s]) return parseColor(NAMED[s]);
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  }
  m = s.match(/^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)/);
  if (m) return m.slice(1, 4).map(x => x.endsWith('%') ? Math.round(parseFloat(x) * 2.55) : Math.round(parseFloat(x)));
  m = s.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/);
  if (m) {
    const [h, sat, l] = [Number(m[1]) / 360, Number(m[2]) / 100, Number(m[3]) / 100];
    const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(x => Math.round(x * 255));
  }
  return null;
}
const hexOf = c => '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)|\b(?:white|black|red|green|blue|gray|grey|yellow|orange|purple|pink|gold|silver|navy|teal|crimson|beige|ivory)\b/g;

/** Longueur CSS → px (rem/em comptés à 16 px). null si ce n'est pas une longueur simple. */
export const toPx = v => { const m = String(v).trim().match(/^(-?[\d.]+)(px|rem|em)?$/); if (!m) return null; const n = Number(m[1]); return m[2] === 'rem' || m[2] === 'em' ? n * 16 : m[2] === 'px' || n === 0 ? n : null; };

/** Ce que tokens.json autorise : couleurs, familles de polices, rayons, espacements (avec le nom de leur variable). */
export function tokenPalette(tokens, { fonts = [] } = {}) {
  const trees = [tokens, ...Object.values(tokens?.$themes || {})];
  const colors = [], families = new Set(fonts.map(f => String(f.family || f).toLowerCase())), names = new Set(fonts.map(f => String(f.family || f))), radii = [], spaces = [];
  const entries = trees.flatMap(t => { try { return Object.entries(resolveAliases({ ...flatten(tokens), ...flatten(t) })); } catch { return Object.entries(flatten(t)); } });
  for (const [k, v] of entries) {
    const group = k.split('.')[0];
    const val = String(v);
    if (group === 'color' || parseColor(val)) { const c = parseColor(val); if (c) colors.push({ key: k, var: cssVarName(k), rgb: c }); }
    for (const m of val.matchAll(COLOR_RE)) { const c = parseColor(m[0]); if (c && !colors.some(x => x.key === k && hexOf(x.rgb) === hexOf(c))) colors.push({ key: k, var: cssVarName(k), rgb: c }); }
    if (group === 'font') for (const f of val.split(',')) { const n = f.trim().replace(/^['"]|['"]$/g, ''); families.add(n.toLowerCase()); if (!GENERIC_FONTS.test(n)) names.add(n); }
    if (group === 'radius') { const px = toPx(val); if (px !== null) radii.push({ key: k, var: cssVarName(k), px }); }
    if (group === 'space' || group === 'spacing') { const px = toPx(val); if (px !== null) spaces.push({ key: k, var: cssVarName(k), px }); }
  }
  return { colors, families, names: [...names], radii, spaces };
}

const lineAt = (text, idx) => text.slice(0, idx).split('\n').length;
const nearestColor = (rgb, colors) => colors.map(c => ({ ...c, d: Math.hypot(c.rgb[0] - rgb[0], c.rgb[1] - rgb[1], c.rgb[2] - rgb[2]) })).sort((a, b) => a.d - b.d)[0];
const nearestLen = (px, list) => list.map(c => ({ ...c, d: Math.abs(c.px - Math.abs(px)) })).sort((a, b) => a.d - b.d)[0];

/** Déclarations CSS d'un document (blocs <style>, attributs style, ou fichier CSS), avec leur position. */
function declarations(text, isCss) {
  const out = [];
  const blocks = isCss ? [{ css: text, at: 0 }] : [
    ...[...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => ({ css: m[1], at: m.index + m[0].indexOf(m[1]) })),
    ...[...text.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)].map(m => ({ css: m[1], at: m.index + m[0].indexOf(m[1]), inline: true })),
  ];
  for (const b of blocks) {
    const css = b.css.replace(/\/\*[\s\S]*?\*\//g, m => ' '.repeat(m.length));
    for (const m of css.matchAll(/(^|[;{\s])(--[\w-]+|[a-z-]+)\s*:\s*([^;{}]+)(?=;|}|$)/gi)) {
      const idx = b.at + m.index + m[1].length;
      out.push({ prop: m[2].toLowerCase(), value: m[3].trim(), index: idx });
    }
  }
  return out;
}

/** Règles en double : même sélecteur, même contexte @media, propriété redéfinie avec une autre valeur. */
export function duplicateRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const seen = new Map();
  // Contexte simple : on suit les @media / @supports ouverts.
  let depth = 0, ctx = [], i = 0;
  const re = /([^{}]+)\{|\}/g;
  let m;
  while ((m = re.exec(clean))) {
    if (m[0] === '}') { if (ctx.length && ctx.at(-1).depth === depth) ctx.pop(); depth = Math.max(0, depth - 1); continue; }
    const sel = m[1].trim();
    depth++;
    if (sel.startsWith('@')) { ctx.push({ sel, depth }); continue; }
    const end = clean.indexOf('}', re.lastIndex);
    const body = clean.slice(re.lastIndex, end);
    const props = Object.fromEntries([...body.matchAll(/([a-z-]+)\s*:\s*([^;]+)/gi)].map(x => [x[1].toLowerCase(), x[2].trim()]));
    if (/^(from|to|\d+%)/.test(sel)) continue; // keyframes
    const key = `${ctx.map(c => c.sel).join(' ')}|${sel.replace(/\s+/g, ' ')}`;
    if (seen.has(key)) {
      const before = seen.get(key);
      const clash = Object.keys(props).filter(p => p in before && before[p] !== props[p]);
      if (clash.length) out.push({ selector: sel.replace(/\s+/g, ' ').slice(0, 80), props: clash.map(p => `${p} : ${before[p]} puis ${props[p]}`) });
      Object.assign(before, props);
    } else seen.set(key, { ...props });
    i++;
  }
  return out;
}

/** Familles d'un raccourci font (« 500 14px/1.4 var(--font-body) », « 400 calc(var(--x) * 1.2)/2 "Amiri", serif »). */
export function fontShorthandFamily(v) {
  const toks = []; let d = 0, cur = '';
  for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (/\s/.test(ch) && !d) { if (cur) toks.push(cur); cur = ''; } else cur += ch; }
  if (cur) toks.push(cur);
  const size = t => /^[\d.]+(px|rem|em|%|pt|vw|vh|vmin|vmax|ch|ex)?(\/\S+)?$/.test(t) && /[a-z%]|\//.test(t) || /^(calc|clamp|min|max|var)\(.*\)(\/\S+)?$/.test(t) || /^(xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)(\/\S+)?$/.test(t);
  let i = -1;
  for (let k = 0; k < toks.length - 1; k++) if (size(toks[k])) i = k;
  return i < 0 ? '' : toks.slice(i + 1).join(' ');
}

/**
 * Lint d'un fichier contre les tokens.
 * @returns {{issues: {type:string, value:string, line:number, prop:string, suggestion?:string}[], counts: Record<string, number>}}
 */
export function lintText(text, tokens, { fonts = [], css = false, archetype = null } = {}) {
  const pal = tokenPalette(tokens, { fonts });
  const issues = [];
  const push = x => { if (!issues.some(y => y.type === x.type && y.value === x.value && y.line === x.line)) issues.push(x); };
  for (const d of declarations(text, css)) {
    const line = lineAt(text, d.index);
    const v = d.value.replace(/!important/i, '').trim();
    if (/^url\(/i.test(v)) continue;
    // Couleurs (y compris dans les dégradés, ombres, bordures, variables).
    // Un masque n'affiche pas sa couleur : seule sa transparence compte.
    const isMask = /^(-webkit-)?mask/i.test(d.prop);
    for (const m of isMask ? [] : v.replace(/url\([^)]*\)/gi, '').matchAll(COLOR_RE)) {
      if (/^(var|color-mix)/i.test(m[0])) continue;
      const c = parseColor(m[0]);
      if (!c || !pal.colors.length) continue;
      if (pal.colors.some(t => hexOf(t.rgb) === hexOf(c))) continue;
      // Noir et blanc purs en transparence (ombres, voiles) : tolérés.
      if (/(rgba?|hsla?)\(|#[0-9a-f]{8}\b/i.test(m[0]) && (hexOf(c) === '#000000' || hexOf(c) === '#ffffff') && /\/|,\s*[\d.]+\s*\)$|#[0-9a-f]{8}/i.test(m[0])) continue;
      const n = nearestColor(c, pal.colors);
      push({ type: 'couleur', prop: d.prop, value: m[0], line, suggestion: n ? `var(${n.var}) ${hexOf(n.rgb)}` : '' });
    }
    // Polices.
    if (d.prop === 'font-family' || d.prop === 'font') {
      const fam = d.prop === 'font' ? fontShorthandFamily(v) : v;
      for (const f of fam.split(',').map(x => x.trim().replace(/^['"]|['"]$/g, '')).filter(x => x && !/^(var|env)\(|^(inherit|initial|unset|revert)$/i.test(x))) {
        if (GENERIC_FONTS.test(f) || pal.families.has(f.toLowerCase())) continue;
        push({ type: 'police', prop: d.prop, value: f, line, suggestion: pal.names.slice(0, 3).join(', ') });
      }
    }
    // Rayons.
    if (/^border(-[a-z]+)*-radius$/.test(d.prop) && pal.radii.length) {
      for (const part of v.split(/[\s/]+/)) {
        const px = toPx(part);
        if (px === null || px === 0 || px >= 999 || pal.radii.some(r => Math.abs(r.px - px) < 0.5)) continue;
        const n = nearestLen(px, pal.radii);
        push({ type: 'rayon', prop: d.prop, value: part, line, suggestion: n ? `var(${n.var}) ${n.px}px` : '' });
      }
    }
    // Espacements.
    if (/^(margin|padding)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(gap|row-gap|column-gap)$/.test(d.prop) && pal.spaces.length) {
      for (const part of v.split(/\s+/)) {
        const px = toPx(part);
        if (px === null || Math.abs(px) <= 2 || pal.spaces.some(s => Math.abs(s.px - Math.abs(px)) < 0.5)) continue;
        const n = nearestLen(px, pal.spaces);
        push({ type: 'espacement', prop: d.prop, value: part, line, suggestion: n ? `var(${n.var}) ${n.px}px` : '' });
      }
    }
  }
  const cssText = css ? text : [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  for (const d of duplicateRules(cssText)) issues.push({ type: 'doublon', prop: d.props.join(' ; '), value: d.selector, line: 0 });
  // Tic : étiquettes entre crochets (« [ LECTURE ] », « [01] ») répétées.
  const visible = css ? '' : text.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const brackets = [...new Set(visible.match(/\[\s?[A-ZÀ-Ü0-9][A-ZÀ-Ü0-9 ·:\/._-]{0,24}\s?\]/g) || [])];
  if (brackets.length >= 2) issues.push({ type: 'tic', prop: 'texte', value: `étiquettes entre crochets (${brackets.slice(0, 4).join(', ')})`, line: 0, suggestion: 'un vrai libellé, ou rien' });
  // Interdits de l'archétype actif (vérifiables mécaniquement) ; les autres sont rappelés à part.
  let manual = [];
  if (archetype) { const a = archetypeLint(text, archetype, { css, tokens }); issues.push(...a.issues); manual = [...a.manual, ...a.delegated]; }
  const counts = issues.reduce((o, x) => ({ ...o, [x.type]: (o[x.type] || 0) + 1 }), {});
  return { issues, counts, manual, archetype: archetype?.id || null };
}

export function lintFile(file, tokens, opts = {}) {
  return lintText(readFileSync(file, 'utf8'), tokens, { ...opts, css: /\.css$/i.test(file) });
}

export function formatLint(r, { file = '' } = {}) {
  const tail = r.manual?.length ? `\nÀ vérifier à l'œil ou par getdesign check (archétype ${r.archetype}) :\n${r.manual.map(m => `  - ${m.texte}`).join('\n')}` : '';
  if (!r.issues.length) return `✓ ${file ? file + ' : ' : ''}tout passe par les tokens${r.archetype ? ` et les interdits de l'archétype ${r.archetype}` : ''}.${tail}`;
  const label = { interdit: 'Interdit de l\'archétype', couleur: 'Couleur hors tokens', police: 'Police hors tokens', rayon: 'Rayon hors tokens', espacement: 'Espacement hors tokens', doublon: 'Règle CSS en double qui se contredit', tic: 'Tic visuel' };
  const lines = [`${r.issues.length} écart(s)${file ? ` dans ${file}` : ''} : ${Object.entries(r.counts).map(([k, n]) => `${n} ${k}`).join(', ')}`];
  for (const x of r.issues) lines.push(`  ${x.line ? `l.${String(x.line).padEnd(5)}` : '       '}${label[x.type]}${x.interdit ? ` « ${x.interdit} »` : ''} : ${x.value}${x.prop && x.type !== 'tic' && x.type !== 'interdit' ? ` (${x.prop})` : ''}${x.suggestion ? ` → ${x.suggestion}` : ''}`);
  return lines.join('\n') + tail;
}
