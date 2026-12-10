// Passe de finition contraignante : par soustraction, et prouvée.
//
// Un modèle à qui l'on dit « fais une passe par soustraction » conclut souvent que son premier jet est
// déjà bon. Ici la passe n'est validée que si :
//   1. le fichier a changé depuis `finition start` (copie « avant » gardée) ;
//   2. le journal compte au moins MIN_COUPES coupes VÉRIFIÉES dans le code : pour chaque type déclaré
//      (conteneur, bordure, ombre, texte, decor, animation), la mesure correspondante a baissé d'autant ;
//   3. les 3 cas limites sont dans le fichier (data-cas="titre-long", "vide", "erreur") et, si un
//      navigateur est là, `getdesign check` ne relève ni débordement, ni état muet, ni moment signature
//      qui bouge encore en reduced-motion ;
//   4. aucun interdit mécanique de l'archétype actif ne reste.
// Sinon : refusée (code 1), avec la raison.
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve, relative, basename, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { readJson, readConfig } from './context.js';
import { slugify } from './library.js';
import { activeArchetype, archetypeLint, cssRules } from './archetype.js';

export const MIN_COUPES = 3;
export const COUPE_TYPES = {
  conteneur: 'conteneurs (div, section, carte, wrapper…) retirés',
  bordure: 'déclarations de bordure retirées',
  ombre: 'ombres retirées (box-shadow, text-shadow, drop-shadow)',
  texte: 'texte visible retiré (au moins 10 caractères par coupe)',
  decor: 'décor retiré (dégradés, pseudo-éléments décoratifs, SVG, flous)',
  animation: 'animations ou transitions retirées',
  autre: 'autre retrait (non vérifiable : ne compte pas dans le minimum)',
};
export const CASES = ['titre-long', 'vide', 'erreur'];

const home = design => join(design, 'work', 'finition');
const sha = t => createHash('sha1').update(t).digest('hex');
const keyOf = (design, file) => slugify(relative(dirname(design), resolve(file)).replace(/\.html?$/i, '')) || slugify(basename(file));

/** Éléments marqués data-cas : { start, end, key } (key : id, sinon balise ouvrante sans les attributs data-cas). */
export function caseElements(markup) {
  const out = [];
  const open = /<([a-z][\w-]*)\b[^>]*\sdata-cas\s*=\s*["'][^"']*["'][^>]*>/gi;
  let m;
  while ((m = open.exec(markup))) {
    const tag = m[1].toLowerCase();
    let end = m.index + m[0].length;
    if (!/\/>$/.test(m[0]) && !/^(img|input|br|hr|meta|link|source)$/.test(tag)) {
      const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, 'gi');
      re.lastIndex = end;
      let depth = 1, t;
      while ((t = re.exec(markup))) { depth += t[0][1] === '/' ? -1 : 1; if (!depth) { end = t.index + t[0].length; break; } }
    }
    const id = m[0].match(/\sid\s*=\s*["']([^"']+)/i)?.[1];
    out.push({ start: m.index, end, key: id ? `#${id}` : normOpen(m[0]) });
    open.lastIndex = end;
  }
  return out;
}
const normOpen = tag => tag.replace(/\sdata-cas(-texte)?\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/\s+/g, ' ');

/** Retire les éléments donnés (par clé) du balisage ; keys null : tous les data-cas. */
function stripElements(markup, keys = null) {
  let els;
  if (keys === null) els = caseElements(markup);
  else {
    // Dans « avant », les éléments ne portent pas encore data-cas : on les repère par id ou balise ouvrante.
    els = [];
    const open = /<([a-z][\w-]*)\b[^>]*>/gi;
    let m;
    while ((m = open.exec(markup))) {
      const id = m[0].match(/\sid\s*=\s*["']([^"']+)/i)?.[1];
      if (!keys.has(id ? `#${id}` : normOpen(m[0])) && !keys.has(normOpen(m[0]))) continue;
      const tag = m[1].toLowerCase();
      let end = m.index + m[0].length;
      if (!/^(img|input|br|hr|meta|link|source)$/.test(tag)) {
        const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, 'gi');
        re.lastIndex = end;
        let depth = 1, t;
        while ((t = re.exec(markup))) { depth += t[0][1] === '/' ? -1 : 1; if (!depth) { end = t.index + t[0].length; break; } }
      }
      els.push({ start: m.index, end });
      open.lastIndex = end;
    }
  }
  let out = markup;
  for (const e of [...els].reverse()) out = out.slice(0, e.start) + out.slice(e.end);
  return out;
}

const markupOf = html => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '');

/**
 * Mesures avant / après. Les cas limites (data-cas) sont mis de côté des deux côtés : les ajouter ou les
 * compléter pendant la passe ne doit ni masquer ni gonfler ce qui a été retiré ailleurs.
 */
export function finitionPair(before, after) {
  const keys = new Set(caseElements(markupOf(after)).map(e => e.key));
  return { avant: finitionMetrics(before, { markup: stripElements(markupOf(before), keys) }), apres: finitionMetrics(after, { markup: stripElements(markupOf(after)) }) };
}

/** Mesures du code qui servent à vérifier les coupes. */
export function finitionMetrics(html, { markup: given = null } = {}) {
  const body = html.replace(/<!--[\s\S]*?-->/g, '');
  const markup = given ?? markupOf(html);
  const rules = cssRules(body);
  const decls = rules.flatMap(r => r.decls);
  const inline = [...markup.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)].flatMap(m => m[1].split(';').map(d => { const kv = d.match(/^\s*([-a-z]+)\s*:\s*(.+)$/i); return kv ? { prop: kv[1].toLowerCase(), value: kv[2].trim() } : null; }).filter(Boolean));
  const all = [...decls, ...inline];
  const none = v => /^(none|0|0px|transparent)$/i.test(v.trim());
  return {
    conteneur: (markup.match(/<(div|section|article|aside|figure|fieldset|span|header|footer|main|nav|ul|ol|li)\b/gi) || []).length,
    bordure: all.filter(d => /^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-width|-style|-color)?$/.test(d.prop) && !none(d.value)).length,
    ombre: all.filter(d => (/^(box|text)-shadow$/.test(d.prop) && !none(d.value)) || (d.prop === 'filter' && /drop-shadow/.test(d.value))).length,
    texte: markup.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, '').length,
    decor: all.filter(d => /gradient\(/.test(d.value) && !/^(-webkit-)?mask/.test(d.prop)).length
      + rules.filter(r => /::?(before|after)\b/.test(r.selector) && r.decls.some(d => d.prop === 'content' && !/^(""|''|none)$/.test(d.value))).length
      + (markup.match(/<svg\b/gi) || []).length
      + all.filter(d => /^(backdrop-filter|filter)$/.test(d.prop) && /blur\(/.test(d.value)).length,
    animation: all.filter(d => /^(animation|animation-name|transition|transition-property)$/.test(d.prop) && !none(d.value)).length,
  };
}

const journalFile = (design, key) => join(home(design), key, 'journal.json');

export function readJournal(design, file) {
  const f = file ? resolve(file) : readJson(join(home(design), 'en-cours.json'), {}).file;
  if (!f) return null;
  const key = keyOf(design, f);
  const j = readJson(journalFile(design, key), null);
  return j ? { ...j, key } : null;
}

/** Ouvre la passe : garde la copie « avant » et un journal vide. */
export function startFinition(design, file) {
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`Fichier introuvable : ${file}`);
  const key = keyOf(design, abs);
  const dir = join(home(design), key);
  mkdirSync(dir, { recursive: true });
  copyFileSync(abs, join(dir, 'avant.html'));
  const j = { file: abs, startedAt: new Date().toISOString(), avant: sha(readFileSync(abs)), coupes: [], valide: null };
  writeFileSync(journalFile(design, key), JSON.stringify(j, null, 2) + '\n');
  writeFileSync(join(home(design), 'en-cours.json'), JSON.stringify({ file: abs }, null, 2) + '\n');
  return { ...j, key, metrics: finitionMetrics(readFileSync(abs, 'utf8')) };
}

/** Note une coupe dans le journal. */
export function addCoupe(design, file, { type, quoi, pourquoi = '' }) {
  if (!COUPE_TYPES[type]) throw new Error(`Type de coupe inconnu : ${type}. Types : ${Object.keys(COUPE_TYPES).join(', ')}`);
  if (!String(quoi || '').trim()) throw new Error('Dis ce qui a été retiré : --quoi "…"');
  const j = readJournal(design, file);
  if (!j) throw new Error('Aucune passe de finition ouverte pour ce fichier : getdesign finition start <fichier>');
  j.coupes.push({ type, quoi: quoi.trim(), pourquoi: pourquoi.trim(), at: new Date().toISOString() });
  j.valide = null;
  const { key, ...rest } = j;
  writeFileSync(journalFile(design, key), JSON.stringify(rest, null, 2) + '\n');
  return j;
}

/**
 * Vérifie la passe. check : fonction async (fichier) → rapport de getdesign check, ou null sans navigateur.
 * Renvoie { ok, reasons, verified, metrics: {avant, apres}, cases, check }.
 */
export async function validateFinition(design, file, { check = null } = {}) {
  const j = readJournal(design, file);
  if (!j) throw new Error('Aucune passe de finition ouverte : getdesign finition start <fichier>');
  const html = readFileSync(j.file, 'utf8');
  const before = readFileSync(join(home(design), j.key, 'avant.html'), 'utf8');
  const { avant, apres } = finitionPair(before, html);
  const reasons = [];
  if (sha(html) === j.avant) reasons.push('Le fichier n\'a pas changé depuis `finition start` : une passe de finition retire quelque chose.');

  // Coupes vérifiées, type par type.
  const byType = {};
  for (const c of j.coupes) (byType[c.type] ??= []).push(c);
  const verified = [];
  for (const [type, list] of Object.entries(byType)) {
    if (type === 'autre') continue;
    const drop = avant[type] - apres[type];
    const need = type === 'texte' ? 10 : 1;
    const n = Math.max(0, Math.min(list.length, Math.floor(drop / need)));
    verified.push(...list.slice(0, n).map(c => ({ ...c, verifie: true })));
    if (n < list.length) reasons.push(`${list.length} coupe(s) « ${type} » déclarée(s), mais le code n'en montre que ${n} (${COUPE_TYPES[type]} : ${avant[type]} → ${apres[type]}).`);
  }
  if (verified.length < MIN_COUPES) reasons.push(`${verified.length} coupe(s) vérifiée(s) sur ${MIN_COUPES} exigées. Retire ce qui ne justifie pas sa présence (conteneurs redondants, bordures, ombres, texte superflu, décor) et note chaque retrait : getdesign finition coupe --type … --quoi "…".`);

  // Cas limites présents.
  const cases = Object.fromEntries(CASES.map(c => [c, (html.match(new RegExp(`data-cas\\s*=\\s*["']${c}["']`, 'g')) || []).length]));
  const missing = CASES.filter(c => !cases[c]);
  if (missing.length) reasons.push(`Cas limite(s) absent(s) du fichier : ${missing.map(c => `data-cas="${c}"`).join(', ')} (intitulé le plus long des vraies données, état vide avec une action, erreur annoncée et rattrapable).`);

  // Interdits de l'archétype.
  const arch = activeArchetype(design);
  const tokens = readJson(join(design, 'tokens.json'), null);
  const inter = arch ? archetypeLint(html, arch, { tokens }).issues : [];
  if (inter.length) reasons.push(`${inter.length} interdit(s) de l'archétype ${arch.id} : ${inter.slice(0, 4).map(x => `${x.interdit} (${x.value})`).join(' ; ')}${inter.length > 4 ? '…' : ''}`);

  // Contrôle dans le navigateur : cas limites, moment signature, reduced-motion, contraste.
  let rep = null;
  if (check) {
    rep = await check(j.file);
    if (rep) {
      // Un moment signature spécifié mais jamais joué n'a pas de fallback vérifié : la passe n'est pas finie.
      const hard = rep.problems.filter(p => p.level === 'bloquant' || p.code === 'signature-non-jouee' || (p.level === 'erreur' && /^(cas-limite|signature|signature-reduced-motion|reduced-motion|contraste)$/.test(p.code)));
      if (hard.length) reasons.push(`getdesign check : ${hard.length} problème(s) qui bloquent la finition — ${hard.slice(0, 5).map(p => p.message).join(' ; ')}`);
    }
  }

  const ok = !reasons.length;
  const others = rep ? rep.problems.filter(p => p.level === 'erreur' && !/^(cas-limite|signature|signature-reduced-motion|reduced-motion|contraste)$/.test(p.code)).map(p => p.message) : [];
  const result = { ok, reasons, verified, metrics: { avant, apres }, cases, archetype: arch?.id || null, check: rep ? { problems: rep.problems.length, others } : null };
  const { key, ...rest } = j;
  rest.valide = ok ? { at: new Date().toISOString(), apres: sha(html), coupes: verified.length } : null;
  rest.derniereVerification = { at: new Date().toISOString(), ok, reasons };
  writeFileSync(journalFile(design, key), JSON.stringify(rest, null, 2) + '\n');
  if (ok) recordInVersion(design, j.file, rest);
  return result;
}

/** Si le fichier est un rendu de design/versions/<id>/, la passe validée est notée dans son meta.json. */
function recordInVersion(design, file, j) {
  const rel = relative(join(design, 'versions'), file);
  if (rel.startsWith('..') || !rel.includes('/')) return;
  const [id, ...rest] = rel.split(/[\/\\]/);
  const metaFile = join(design, 'versions', id, 'meta.json');
  if (!existsSync(metaFile)) return;
  const meta = readJson(metaFile, {});
  meta.finition ??= {};
  meta.finition[rest.join('/')] = { at: j.valide.at, coupes: j.coupes.map(c => `${c.type} : ${c.quoi}`) };
  writeFileSync(metaFile, JSON.stringify(meta, null, 2) + '\n');
}

export function formatFinition(r, j) {
  const lines = [];
  lines.push(r.ok ? `✓ Passe de finition validée (${r.verified.length} coupes vérifiées, 3 cas limites, ${r.archetype ? `interdits ${r.archetype} respectés` : 'aucun archétype'}).` : '✖ Passe de finition REFUSÉE :');
  for (const x of r.reasons) lines.push(`  - ${x}`);
  if (r.check?.others?.length) lines.push(`\nÀ corriger aussi (getdesign check, hors critères de la passe) :\n${r.check.others.map(m => `  · ${m}`).join('\n')}`);
  if (r.check === null) lines.push('\n· Contrôle navigateur non fait (--no-check ou pas de Chrome) : débordement, états et fallback des moments signature non vérifiés.');
  lines.push('\nMesures avant → après :');
  for (const k of Object.keys(r.metrics.avant)) lines.push(`  ${k.padEnd(10)} ${String(r.metrics.avant[k]).padStart(6)} → ${r.metrics.apres[k]}`);
  if (j?.coupes?.length) { lines.push('\nJournal de coupes :'); for (const c of j.coupes) lines.push(`  ${r.verified.some(v => v.at === c.at) ? '✓' : '·'} [${c.type}] ${c.quoi}${c.pourquoi ? ` — ${c.pourquoi}` : ''}`); }
  return lines.join('\n');
}
