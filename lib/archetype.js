// Architecture en deux couches.
//
// 1. Le noyau (template/core/noyau.md) : la méthode, identique pour tout projet (primitifs codés, vrai
//    contenu + 3 cas limites, critères mécaniques, moment signature spécifié, passe de finition prouvée).
// 2. L'archétype (template/archetypes/<id>/) : la direction artistique, interchangeable. Un pack compact :
//    archetype.json (critères mécaniques, tokens de structure, interdits vérifiables), pack.md (tokens
//    visuels, image, grammaire de motion), primitives.html (en-tête, liste, formulaire, bouton, vide, erreur).
//
// Aucun archétype par défaut : un projet en choisit un (getdesign archetype use <id>) ou aucun.
// Seul le pack ACTIF est copié dans design/archetype/ et servi aux modèles (payload léger).
// Les familles de design (template/library/families) restent ce qu'elles sont : une lecture parmi d'autres.
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, cpSync, rmSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readJson, readConfig, tokensAreTemplate } from './context.js';
import { tokensToVars } from './tokens.js';

const TPL = join(dirname(fileURLToPath(import.meta.url)), '..', 'template');
export const CORE_FILE = join(TPL, 'core', 'noyau.md');
const BUILTIN = join(TPL, 'archetypes');
const userDir = () => join(process.env.GETDESIGN_HOME || join(homedir(), '.getdesign'), 'archetypes');

/** Budget du payload servi (noyau + pack actif + signatures), en octets. Au-delà, le contexte se dilue. */
export const PACK_BUDGET = 10_000;

const readText = p => existsSync(p) ? readFileSync(p, 'utf8') : '';

function loadFrom(dir, source) {
  const meta = readJson(join(dir, 'archetype.json'), null);
  if (!meta?.id) return null;
  return { ...meta, dir, source };
}

/** Archétypes livrés + ceux de l'utilisateur (~/.getdesign/archetypes/<id>/, même id = remplace). */
export function listArchetypes() {
  const out = new Map();
  for (const [base, source] of [[BUILTIN, 'livré'], [userDir(), 'perso']]) {
    if (!existsSync(base)) continue;
    for (const d of readdirSync(base, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const a = loadFrom(join(base, d.name), source);
      if (a) out.set(a.id, a);
    }
  }
  return [...out.values()];
}

export function findArchetype(id) {
  if (!id) return null;
  const all = listArchetypes();
  return all.find(a => a.id === id) || all.find(a => a.id.startsWith(id)) || null;
}

const activeDir = design => join(design, 'archetype');

/** Archétype actif du projet (copie dans design/archetype/), ou null. */
export function activeArchetype(design) {
  const id = readConfig(design).archetype;
  if (!id) return null;
  const local = loadFrom(activeDir(design), 'projet');
  if (local && local.id === id) return local;
  return findArchetype(id);
}

const STRUCT_GROUPS = ['radius', 'shadow', 'ease', 'duration'];

/**
 * Active un archétype : copie son pack dans design/archetype/, l'inscrit dans design.config.json et
 * reporte ses tokens de STRUCTURE (rayons, ombres, courbes, durées) dans tokens.json. Les couleurs,
 * polices et tailles du projet ne sont jamais touchées. Les tokens d'avant sont gardés pour `archetype off`.
 */
export function useArchetype(design, id, { tokens = true, force = false } = {}) {
  const a = findArchetype(id);
  if (!a) throw new Error(`Archétype inconnu : ${id}. Disponibles : ${listArchetypes().map(x => x.id).join(', ')}`);
  const dst = activeDir(design);
  const backup = join(dst, 'tokens.avant.json');
  const keepBackup = existsSync(backup) ? readFileSync(backup) : null;
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  for (const f of ['archetype.json', 'pack.md', 'primitives.html']) if (existsSync(join(a.dir, f))) copyFileSync(join(a.dir, f), join(dst, f));
  const changed = [], kept = [];
  const tokFile = join(design, 'tokens.json');
  if (tokens && a.tokens && existsSync(tokFile)) {
    // On part toujours des tokens d'avant le premier archétype : changer d'archétype ne laisse rien de l'ancien.
    if (keepBackup) writeFileSync(tokFile, keepBackup);
    const cur = readJson(tokFile, {});
    // Projet qui a déjà sa direction : on ajoute ce qui manque, on ne réécrit pas ses valeurs (sauf force).
    const chosen = !tokensAreTemplate(design);
    // La sauvegarde garde l'état d'avant le PREMIER archétype : changer d'archétype puis `off` rend les tokens d'origine.
    writeFileSync(backup, keepBackup || readFileSync(tokFile));
    for (const g of STRUCT_GROUPS) {
      for (const [k, v] of Object.entries(a.tokens[g] || {})) {
        cur[g] ??= {};
        if (JSON.stringify(cur[g][k]?.$value) === JSON.stringify(v.$value)) continue;
        if (cur[g][k] && chosen && !force) { kept.push(`${g}.${k} (projet ${cur[g][k].$value}, archétype ${v.$value})`); continue; }
        changed.push(`${g}.${k}`);
        cur[g][k] = v;
      }
    }
    writeFileSync(tokFile, JSON.stringify(cur, null, 2) + '\n');
  }
  const cfgFile = join(design, 'design.config.json');
  const cfg = readJson(cfgFile, {});
  cfg.archetype = a.id;
  writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');
  return { archetype: a, tokensChanged: changed, tokensKept: kept };
}

/** Retire l'archétype actif ; avec restore, remet les tokens d'avant. */
export function clearArchetype(design, { restore = true } = {}) {
  const dst = activeDir(design);
  const backup = join(dst, 'tokens.avant.json');
  let restored = false;
  if (restore && existsSync(backup)) { copyFileSync(backup, join(design, 'tokens.json')); restored = true; }
  rmSync(dst, { recursive: true, force: true });
  const cfgFile = join(design, 'design.config.json');
  const cfg = readJson(cfgFile, {});
  delete cfg.archetype;
  writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');
  return { restored };
}

const stripComments = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * Le payload servi aux modèles et à Claude Code : noyau + pack actif + primitifs + signatures du projet.
 * Rien d'un archétype inactif, rien des autres familles.
 */
export function archetypePack(design) {
  const core = readText(CORE_FILE).trim();
  const a = activeArchetype(design);
  const parts = [core];
  if (a) {
    parts.push(readText(join(a.dir, 'pack.md')).trim());
    const prim = stripComments(readText(join(a.dir, 'primitives.html'))).replace(/\n{2,}/g, '\n').trim();
    if (prim) parts.push(`## Primitifs codés (${a.name}) : compose avec eux, ne les réinvente pas\n\n\`\`\`html\n${prim}\n\`\`\``);
  } else {
    parts.push('## Archétype : aucun\nAucune direction artistique imposée par getdesign. Choisis-en une si le projet s\'y prête : `getdesign archetype list`.');
  }
  const sig = readJson(join(design, 'signatures.json'), { signatures: [] }).signatures || [];
  if (sig.length) parts.push('## Moments signature spécifiés (design/signatures.json)\n\n' + sig.map(s => `- **${s.id}** (flux ${s.flux}) : ${s.declencheur} → ${s.mecanique} ; ${s.physique} ; reduced-motion : ${s.reduced_motion}`).join('\n'));
  const text = parts.join('\n\n---\n\n');
  return { archetype: a, text, bytes: Buffer.byteLength(text), budget: PACK_BUDGET };
}

/* ---------- Interdits vérifiables de l'archétype ---------- */

const MAIN_PROPS = /^(all|transform|translate|scale|rotate|clip-path|inset|top|left|right|bottom|width|height|max-height|margin.*|filter|border-radius)$/;
const GENERIC_EASE = /^(ease|linear|ease-in|ease-out|ease-in-out)$/;
const toMs = v => { const m = String(v).match(/^(-?[\d.]+)(ms|s)$/); return m ? parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1) : null; };

/** Découpe sur les virgules hors parenthèses. */
const splitTop = s => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur); return out.map(x => x.trim()); };
/** Découpe sur les espaces hors parenthèses. */
const splitSpaces = s => { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (/\s/.test(ch) && !d) { if (cur) out.push(cur); cur = ''; } else cur += ch; } if (cur) out.push(cur); return out; };

/** Règles CSS les plus internes (sélecteur, déclarations), avec l'indication « dans un bloc reduced-motion ». */
export function cssRules(text, { css = false } = {}) {
  const blocks = css ? [{ code: text, offset: 0 }] : [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => ({ code: m[1], offset: m.index + m[0].indexOf(m[1]) }));
  const rules = [];
  for (const { code: raw, offset } of blocks) {
    const code = raw.replace(/\/\*[\s\S]*?\*\//g, m => ' '.repeat(m.length));
    // Zones @media (prefers-reduced-motion…) : par appariement d'accolades.
    const reduced = [];
    for (const m of code.matchAll(/@media[^{]*prefers-reduced-motion[^{]*\{/g)) {
      let d = 1, i = m.index + m[0].length;
      while (i < code.length && d) { if (code[i] === '{') d++; else if (code[i] === '}') d--; i++; }
      reduced.push([m.index, i]);
    }
    for (const m of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = m[1].trim().replace(/\s+/g, ' ');
      if (selector.startsWith('@') || /^(from|to|\d+%)/.test(selector)) continue;
      const decls = [];
      for (const d of m[2].split(';')) { const kv = d.match(/^\s*([-a-z]+)\s*:\s*([\s\S]+?)\s*$/i); if (kv) decls.push({ prop: kv[1].toLowerCase(), value: kv[2].replace(/!important/i, '').trim() }); }
      const at = offset + m.index;
      rules.push({ selector, decls, reduced: reduced.some(([a, b]) => m.index >= a && m.index < b), line: text.slice(0, at).split('\n').length });
    }
  }
  return rules;
}

/** Variables CSS déclarées dans le fichier (:root, etc.), pour lire les durées et courbes réelles. */
export function customProps(rules) {
  const map = {};
  for (const x of rules) for (const d of x.decls) if (d.prop.startsWith('--')) map[d.prop] = d.value;
  return map;
}
const resolveVars = (v, map, depth = 0) => depth > 5 ? v : v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (all, name, fb) => name in map ? resolveVars(map[name], map, depth + 1) : fb ? resolveVars(fb.trim(), map, depth + 1) : all);
const EASE_VAR = /^var\(--[\w-]*(ease|easing|curve|spring|bezier|courbe)/i;

/** Transitions d'une règle : [{prop, duration, ease, delay}]. Une durée en variable non résolue compte pour 300 ms. */
function transitionsOf(rawDecls, map = {}) {
  const decls = rawDecls.map(d => ({ ...d, value: resolveVars(d.value, map) }));
  const ms = p => toMs(p) ?? (/^var\(/.test(p) && !EASE_VAR.test(p) ? 300 : null);
  const out = [];
  const sh = decls.filter(d => d.prop === 'transition').at(-1);
  if (sh) for (const item of splitTop(sh.value)) {
    const parts = splitSpaces(item);
    const times = parts.filter(p => ms(p) !== null);
    const ease = parts.find(p => GENERIC_EASE.test(p) || /^(cubic-bezier|linear|steps)\(/.test(p) || EASE_VAR.test(p)) || '';
    const prop = parts.find(p => ms(p) === null && p !== ease) || 'all';
    out.push({ prop, duration: times[0] ? ms(times[0]) : 0, delay: times[1] ? ms(times[1]) : 0, ease });
  }
  const long = k => decls.filter(d => d.prop === `transition-${k}`).at(-1)?.value;
  if (long('property') || long('duration')) {
    const props = splitTop(long('property') || 'all'), durs = splitTop(long('duration') || '0s'), eases = splitTop(long('timing-function') || ''), delays = splitTop(long('delay') || '0s');
    props.forEach((p, i) => out.push({ prop: p, duration: ms(durs[i % durs.length]), delay: ms(delays[i % delays.length]), ease: eases[i % eases.length] || '' }));
  } else if (out.length && long('timing-function')) out.forEach(t => { t.ease = splitTop(long('timing-function'))[0]; });
  return out;
}

const INTERACTIVE = /(^|[\s>+~,(])(button|a|input|select|textarea|summary)\b|\[role=["']?button|\.btn|[-_]btn|button|:hover|:active|:focus/i;

const RULES = {
  'easing-generique'(rules, r, text) {
    const out = [], map = customProps(rules);
    for (const x of rules) {
      if (x.reduced) continue;
      for (const t of transitionsOf(x.decls, map)) {
        // Transitions principales seulement (≥ 200 ms, déplacement ou forme). Une barre de progression qui suit
        // le temps de lecture est linéaire par nature : tolérée.
        if (!MAIN_PROPS.test(t.prop) || (t.duration ?? 0) < 200) continue;
        if (t.ease === 'linear' && /progress|fill|knob|seek|scrub|timeline|buffer|elapsed/i.test(x.selector)) continue;
        if (!t.ease || GENERIC_EASE.test(t.ease)) out.push({ line: x.line, value: `${x.selector} : transition ${t.prop} ${t.duration}ms ${t.ease || '(easing par défaut)'}`, suggestion: 'var(--ease-spring) sur var(--duration-spring), ou une cubic-bezier des tokens' });
      }
    }
    for (const m of text.matchAll(/easing\s*:\s*['"](ease|linear|ease-in|ease-out|ease-in-out)['"]/g)) out.push({ line: text.slice(0, m.index).split('\n').length, value: `animate() avec easing « ${m[1]} »`, suggestion: 'easing: \'var(--ease-spring)\' ne marche pas en JS : copie la valeur du token' });
    return out;
  },
  degrade(rules) {
    return rules.flatMap(x => x.decls.filter(d => /gradient\(/.test(d.value) && !/^(mask|-webkit-mask)/.test(d.prop)).map(d => ({ line: x.line, value: `${x.selector} : ${d.prop}: ${d.value.slice(0, 60)}`, suggestion: 'fond uni des tokens, séparation par l\'espace ou un filet' })));
  },
  'ombre-max'(rules, r) {
    const max = r.blur ?? 16;
    return rules.flatMap(x => x.decls.filter(d => d.prop === 'box-shadow' && d.value !== 'none').flatMap(d => splitTop(d.value).filter(s => !/^inset\b/.test(s)).map(s => {
      const lens = splitSpaces(s).filter(p => /^-?[\d.]+(px)?$/.test(p)).map(parseFloat);
      return { s, blur: lens[2] ?? 0 };
    }).filter(o => o.blur > max).map(o => ({ line: x.line, value: `${x.selector} : ombre de ${o.blur}px de flou`, suggestion: `${max}px au plus, et seulement sur ce qui flotte` }))));
  },
  'rayon-max'(rules, r) {
    const max = r.px ?? 8;
    return rules.flatMap(x => x.decls.filter(d => /^border(-[a-z]+)*-radius$/.test(d.prop)).flatMap(d => splitSpaces(d.value.replace('/', ' ')).map(p => ({ p, px: /px$/.test(p) ? parseFloat(p) : /rem$/.test(p) ? parseFloat(p) * 16 : null })).filter(o => o.px !== null && o.px > max && o.px < 999).map(o => ({ line: x.line, value: `${x.selector} : rayon ${o.p}`, suggestion: `${max}px au plus (pilule : 999px)` }))));
  },
  'animation-infinie'(rules) {
    return rules.filter(x => !x.reduced && !/(load|spin|busy|progress|skeleton)/i.test(x.selector)).flatMap(x => x.decls.filter(d => (d.prop === 'animation' || d.prop === 'animation-iteration-count') && /\binfinite\b/.test(d.value)).map(d => ({ line: x.line, value: `${x.selector} : ${d.prop}: ${d.value.slice(0, 60)}`, suggestion: 'une animation se joue une fois, sur un événement' })));
  },
  'delai-action'(rules, r) {
    const max = r.ms ?? 200;
    const out = [], map = customProps(rules);
    for (const x of rules) {
      if (x.reduced || !INTERACTIVE.test(x.selector)) continue;
      for (const t of transitionsOf(x.decls, map)) {
        if ((t.delay ?? 0) > 0) out.push({ line: x.line, value: `${x.selector} : délai de ${t.delay}ms avant la réponse`, suggestion: 'aucun délai sur une action' });
        else if ((t.duration ?? 0) > max) out.push({ line: x.line, value: `${x.selector} : transition de ${t.duration}ms sur un élément d'action`, suggestion: `${max}ms au plus` });
      }
      for (const d of x.decls) if (d.prop === 'animation-delay' && (toMs(d.value) ?? 0) > 0) out.push({ line: x.line, value: `${x.selector} : animation-delay ${d.value}`, suggestion: 'aucun délai sur une action' });
    }
    return out;
  },
  'halo-litteral'(rules) {
    const literal = v => /#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch|lab)a?\(/i.test(v.replace(/var\([^)]*\)/g, ''));
    return rules.flatMap(x => x.decls.filter(d => /radial-gradient\(|conic-gradient\(/.test(d.value) && literal(d.value.match(/(radial|conic)-gradient\(([\s\S]*)\)/)?.[2] || '')).map(d => ({ line: x.line, value: `${x.selector} : halo en couleur littérale`, suggestion: 'var(--media-ambient) extraite du média affiché' })));
  },
  'corps-max'(rules, r) {
    const max = r.px ?? 15;
    return rules.filter(x => /(^|[\s,])(body|html|p|li|td|\.[\w-]*(body|text|row|cell)[\w-]*)\b/.test(x.selector) && !/h[1-6]|title|display|hero/i.test(x.selector)).flatMap(x => x.decls.filter(d => d.prop === 'font-size').map(d => ({ d, px: /px$/.test(d.value) ? parseFloat(d.value) : /rem$/.test(d.value) ? parseFloat(d.value) * 16 : null })).filter(o => o.px > max).map(o => ({ line: x.line, value: `${x.selector} : corps ${o.d.value}`, suggestion: `${max}px au plus` })));
  },
};

/**
 * Vérifie les interdits mécaniques de l'archétype sur un HTML (ou un CSS).
 * Les interdits sans règle (regle: null) ou contrôlés ailleurs (type controle) sont listés à part.
 */
export function archetypeLint(text, archetype, { css = false, tokens = null } = {}) {
  if (!archetype) return { issues: [], manual: [], delegated: [] };
  const rules = cssRules(text, { css });
  // Variables des tokens (tokens.css est souvent lié, pas inclus) : une règle :root factice avant celles du fichier.
  if (tokens) { try { rules.unshift({ selector: ':root', decls: tokensToVars(tokens).map(([name, , , value]) => ({ prop: name, value: String(value) })), reduced: false, line: 0 }); } catch {} }
  const issues = [], manual = [], delegated = [];
  for (const it of archetype.interdits || []) {
    if (!it.regle) { manual.push(it); continue; }
    if (it.regle.type === 'controle') { delegated.push(it); continue; }
    const fn = RULES[it.regle.type];
    if (!fn) { manual.push(it); continue; }
    for (const x of fn(rules, it.regle, text)) issues.push({ type: 'interdit', interdit: it.id, prop: it.texte, ...x });
  }
  return { issues, manual, delegated };
}
