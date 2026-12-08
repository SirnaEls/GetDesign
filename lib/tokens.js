import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, readConfig } from './context.js';

// Groupes de tokens → préfixe de variable CSS (alignés sur les namespaces Tailwind v4).
const PREFIX = {
  color: 'color', font: 'font', fontSize: 'text', fontWeight: 'font-weight', lineHeight: 'leading',
  letterSpacing: 'tracking', space: 'spacing', radius: 'radius', shadow: 'shadow', ease: 'ease',
  duration: 'duration', breakpoint: 'breakpoint', size: 'size', z: 'z',
};

const kebab = s => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_.]+/g, '-').toLowerCase();

/** Aplati un arbre de tokens style DTCG ({ "$value": ... }) en { "color.bg": "#fff" }. */
export function flatten(tree, path = [], out = {}) {
  for (const [k, v] of Object.entries(tree || {})) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) out[[...path, k].join('.')] = v.$value;
    else if (v && typeof v === 'object') flatten(v, [...path, k], out);
    else out[[...path, k].join('.')] = v;
  }
  return out;
}

/** Résout les alias "{color.accent}". */
export function resolveAliases(flat) {
  const res = {};
  const get = (key, seen = new Set()) => {
    if (key in res) return res[key];
    if (seen.has(key)) throw new Error(`Alias circulaire sur ${key}`);
    seen.add(key);
    let v = flat[key];
    if (typeof v === 'string') v = v.replace(/\{([^}]+)\}/g, (_, ref) => {
      if (!(ref in flat)) throw new Error(`Alias inconnu {${ref}} dans ${key}`);
      return get(ref, seen);
    });
    res[key] = v;
    return v;
  };
  for (const k of Object.keys(flat)) get(k);
  return res;
}

export function cssVarName(key) {
  const [group, ...rest] = key.split('.');
  const prefix = PREFIX[group] || kebab(group);
  return `--${prefix}${rest.length ? '-' + rest.map(kebab).join('-') : ''}`;
}

function cssValue(v) {
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

/** En CSS, les alias deviennent des var() : ils suivent donc les thèmes (ex : focus → accent sombre). */
export function tokensToVars(tokens) {
  const raw = flatten(tokens);
  const flat = resolveAliases(raw);
  return Object.entries(raw).map(([k, v]) => [
    cssVarName(k),
    typeof v === 'string' && /\{[^}]+\}/.test(v) ? v.replace(/\{([^}]+)\}/g, (_, r) => `var(${cssVarName(r)})`) : cssValue(v),
    k,
    cssValue(flat[k]),
  ]);
}

export function fontsImport(config) {
  const g = (config.fonts || []).filter(f => (f.source || 'google') === 'google' && f.family);
  if (!g.length) return '';
  const fam = g.map(f => {
    const w = (f.weights || [400, 500, 600, 700]).join(';');
    const ital = f.italic ? `ital,wght@${[...(f.weights || [400])].map(x => `0,${x}`).concat((f.weights || [400]).map(x => `1,${x}`)).join(';')}` : `wght@${w}`;
    return `family=${encodeURIComponent(f.family).replace(/%20/g, '+')}:${ital}`;
  }).join('&');
  return `@import url("https://fonts.googleapis.com/css2?${fam}&display=swap");\n`;
}

export async function buildTokens(dir) {
  const tokens = readJson(join(dir, 'tokens.json'), null);
  if (!tokens) throw new Error('design/tokens.json introuvable ou JSON invalide');
  const config = readConfig(dir);
  const vars = tokensToVars(tokens);
  const themes = tokens.$themes || {};
  const out = join(dir, 'build');
  mkdirSync(out, { recursive: true });

  const head = '/* Généré par getdesign depuis design/tokens.json : ne pas éditer à la main. */\n';
  const themeBlocks = Object.entries(themes).map(([name, t]) =>
    `[data-theme="${name}"] {\n${tokensToVars(t).map(([n, v]) => `  ${n}: ${v};`).join('\n')}\n}`).join('\n\n');

  const css = head + fontsImport(config) + `:root {\n${vars.map(([n, v]) => `  ${n}: ${v};`).join('\n')}\n}\n` +
    (themeBlocks ? '\n' + themeBlocks + '\n' : '');
  writeFileSync(join(out, 'tokens.css'), css);

  // Tailwind v4 : @theme génère les utilitaires (bg-bg, text-fg, font-display, rounded-md…)
  const tw = head + fontsImport(config) + `@theme {\n${vars.map(([n, v]) => `  ${n}: ${v};`).join('\n')}\n}\n` +
    (themeBlocks ? '\n@layer base {\n' + themeBlocks.replace(/^/gm, '  ') + '\n}\n' : '');
  writeFileSync(join(out, 'tailwind.css'), tw);

  const flat = Object.fromEntries(vars.map(([, , k, resolved]) => [k, resolved]));
  writeFileSync(join(out, 'tokens.json'), JSON.stringify(flat, null, 2) + '\n');
  writeFileSync(join(out, 'tokens.ts'), head + `export const tokens = ${JSON.stringify(flat, null, 2)} as const;\n` +
    `export const cssVar = {\n${vars.map(([n, , k]) => `  ${JSON.stringify(k)}: 'var(${n})',`).join('\n')}\n} as const;\n`);
  return ['build/tokens.css', 'build/tailwind.css', 'build/tokens.json', 'build/tokens.ts'];
}
