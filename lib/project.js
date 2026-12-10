// Vue projet : ce qui a été choisi, écran par écran, et la direction qui alimente les tokens de l'app.
//
//   - Chaque comparaison appartient à un écran du parcours (meta.screen, sinon déduit de la demande).
//   - « Adopter » une proposition la désigne comme choix final de son écran.
//   - « En faire la direction du projet » reporte ses variables CSS (:root) et ses polices dans tokens.json
//     et design.config.json : Couleurs, Typo et Composants montrent alors les vraies valeurs de l'app.
//     Les tokens d'avant sont sauvegardés dans la version (tokens.avant.json) pour revenir en arrière.
//   - projectSummary() assemble la vue projet : vision, direction, écrans et leur choix, références clés,
//     ce qu'il reste à décider. Rien n'y fige une famille : la direction est un choix, pas une règle globale.
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, readConfig, listVersions, listComponents, verdictOf, tokensAreTemplate } from './context.js';
import { cssVarName, buildTokens } from './tokens.js';
import { screensOf } from './research.js';
import { readRefs } from './importer.js';
import { findFamily } from './library.js';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Variables CSS déclarées dans les blocs :root d'un HTML. */
export function rootVars(html = '') {
  const vars = {};
  for (const block of String(html).matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const m of block[1].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) vars[m[1]] = m[2].trim();
  }
  return vars;
}

/** Polices Google Fonts chargées par un HTML → format design.config.json "fonts". */
export function googleFonts(html = '') {
  const out = [];
  for (const m of String(html).matchAll(/fonts\.googleapis\.com\/css2?\?([^"'\s>]+)/gi)) {
    for (const f of m[1].replace(/&amp;/g, '&').split('&').filter(x => x.startsWith('family='))) {
      const [name, axes = ''] = decodeURIComponent(f.slice(7).replace(/\+/g, ' ')).split(':');
      const weights = [...new Set((axes.split('@')[1] || '').split(';').map(x => Number(x.split(',').pop().split('..')[0])).filter(n => n >= 100 && n <= 900))];
      if (name && !out.some(o => o.family === name)) out.push({ family: name.trim(), source: 'google', weights: weights.length ? weights : [400, 500, 600, 700] });
    }
  }
  return out;
}

const PREFIX_TO_GROUP = [['font-weight', 'fontWeight'], ['color', 'color'], ['font', 'font'], ['text', 'fontSize'], ['leading', 'lineHeight'], ['tracking', 'letterSpacing'], ['spacing', 'space'], ['radius', 'radius'], ['shadow', 'shadow'], ['ease', 'ease'], ['duration', 'duration']];

const flatKeys = (obj, path = []) => Object.entries(obj || {}).flatMap(([k, v]) =>
  k.startsWith('$') ? [] : v && typeof v === 'object' && !('$value' in v) ? flatKeys(v, [...path, k]) : [[...path, k].join('.')]);

/**
 * Reporte les variables :root d'une proposition dans les tokens. Les noms existants sont gardés (l'app en dépend),
 * les nouveaux sont ajoutés. Seuls les groupes connus (couleurs, polices, tailles, espacements, rayons…) sont repris.
 * @returns {{changed: string[], added: string[]}}
 */
export function applyVarsToTokens(tokens, vars) {
  const byVar = new Map(flatKeys(tokens).map(k => [cssVarName(k), k]));
  const changed = [], added = [];
  for (const [name, value] of Object.entries(vars)) {
    if (/var\(/.test(value) && !byVar.has(name)) continue;
    let key = byVar.get(name);
    if (!key) {
      const hit = PREFIX_TO_GROUP.find(([p]) => name.startsWith(`--${p}-`));
      if (!hit) continue;
      key = `${hit[1]}.${name.slice(hit[0].length + 3)}`;
    }
    const parts = key.split('.');
    let node = tokens;
    for (const p of parts.slice(0, -1)) node = node[p] ??= {};
    const last = parts.at(-1);
    const isNew = !(node[last] && typeof node[last] === 'object');
    const v = /var\(--([\w-]+)\)/.test(value) && byVar.has(`--${value.match(/var\(--([\w-]+)\)/)[1]}`) ? `{${byVar.get(`--${value.match(/var\(--([\w-]+)\)/)[1]}`)}}` : value;
    if (isNew) { node[last] = { $value: v }; added.push(key); }
    else if (node[last].$value !== v) { node[last].$value = v; changed.push(key); }
  }
  return { changed, added };
}

/** Écran d'une comparaison : meta.screen, sinon l'écran du parcours que la demande ou le libellé nomme, sinon le libellé. */
export function screenOf(meta, screens = []) {
  if (meta.screen) return meta.screen;
  const hay = norm(`${meta.label || ''} ${meta.task || ''}`);
  const hit = screens.find(s => [norm(s.name), norm(s.id).replace(/^screen /, '')].filter(Boolean).some(n => (` ${hay} `).includes(` ${n} `)));
  if (hit) return hit.name;
  return meta.label || 'Sans écran';
}

// Une lignée d'itérations (v1 → v2 → … → vN) compte pour une seule proposition : sa dernière passe.
const superseded = v => { const its = v.iterations || [], last = {}; const root = i => i.root || String(i.from || '').replace(/\.html$/, ''); for (const i of its) last[root(i)] = i.file; return new Set([...Object.keys(last).map(r => `${r}.html`), ...its.map(i => i.file)].filter(f => !Object.values(last).includes(f))); };
const proposals = v => { const old = superseded(v); return (v.files || []).filter(f => !f.startsWith('_') && !old.has(f)).map(f => f.replace(/\.html$/, '')); };

/** Versions rangées par écran, avec le choix final de chaque écran. */
export function versionsByScreen(dir) {
  const screens = screensOf(dir);
  const groups = new Map();
  for (const v of listVersions(dir)) {
    const screen = screenOf(v, screens);
    if (!groups.has(screen)) groups.set(screen, []);
    const fb = v.feedback || {};
    const verdicts = verdict => Object.entries(fb).filter(([, x]) => x.verdict === verdict).map(([f, x]) => ({ file: f, reason: x.reason || x.comment || '' }));
    groups.get(screen).push({
      id: v.id, task: v.task, label: v.label, createdAt: v.createdAt, adopted: v.adopted || null,
      proposals: proposals(v), kept: verdicts('keep'), rejected: verdicts('reject'),
      undecided: proposals(v).filter(p => !fb[`${p}.html`]?.verdict && v.adopted !== `${p}.html`),
      families: Object.fromEntries(Object.entries(v.readings || {}).map(([k, r]) => [k, r.famille || ''])),
    });
  }
  const order = screens.map(s => s.name);
  return [...groups].map(([screen, versions]) => {
    const adopted = versions.filter(v => v.adopted).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    const meta = adopted ? readJson(join(dir, 'versions', adopted.id, 'meta.json'), {}) : {};
    const key = adopted?.adopted.replace(/\.html$/, '');
    const final = adopted ? {
      version: adopted.id, file: adopted.adopted, png: existsSync(join(dir, 'versions', adopted.id, `${key}.png`)) ? `versions/${adopted.id}/${key}.png` : null,
      reason: meta.feedback?.[adopted.adopted]?.reason || meta.feedback?.[adopted.adopted]?.comment || '',
      reading: meta.readings?.[key] ? { nom: meta.readings[key].nom, famille: meta.readings[key].famille } : null,
    } : null;
    return { screen, versions, final };
  }).sort((a, b) => {
    const ia = order.indexOf(a.screen), ib = order.indexOf(b.screen);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.screen.localeCompare(b.screen);
  });
}

/** Marque une proposition comme choix final de son écran (sans toucher aux tokens). */
export function adoptProposal(dir, versionId, file, { screen } = {}) {
  const mp = join(dir, 'versions', versionId, 'meta.json');
  const m = readJson(mp, null);
  if (!m) throw new Error(`Version introuvable : ${versionId}`);
  if (!existsSync(join(dir, 'versions', versionId, file))) throw new Error(`Pas de proposition ${file} dans ${versionId}`);
  m.adopted = file;
  if (screen) m.screen = screen;
  writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
  return m;
}

/**
 * Fait d'une proposition la direction du projet : ses variables :root et ses polices vont dans tokens.json
 * et design.config.json, puis design/build est régénéré. Les tokens d'avant restent dans la version.
 */
export async function adoptDirection(dir, versionId, file) {
  const vdir = join(dir, 'versions', versionId);
  const html = existsSync(join(vdir, file)) ? readFileSync(join(vdir, file), 'utf8') : null;
  if (html === null) throw new Error(`Pas de proposition ${file} dans ${versionId}`);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const vars = rootVars(html);
  if (!Object.keys(vars).length) throw new Error(`${file} ne déclare aucune variable dans :root : rien à reporter dans les tokens. Demande à Claude de le faire avec /design-direction.`);
  const tp = join(dir, 'tokens.json');
  const tokens = readJson(tp, {});
  copyFileSync(tp, join(vdir, 'tokens.avant.json'));
  const { changed, added } = applyVarsToTokens(tokens, vars);
  writeFileSync(tp, JSON.stringify(tokens, null, 2) + '\n');
  const fonts = googleFonts(html);
  if (fonts.length) {
    const cp = join(dir, 'design.config.json');
    const cfg = readJson(cp, {});
    // Garde les polices encore utilisées par un token que la proposition ne redéfinit pas (ex : la mono).
    const used = Object.values(tokens.font || {}).map(v => String(v?.$value || "")).join(" | ");
    const kept = (cfg.fonts || []).filter(f => f.family && !fonts.some(n => n.family === f.family) && (used.includes(`"${f.family}"`) || used.split(/[,|]/).some(x => x.trim() === f.family)));
    cfg.fonts = [...fonts, ...kept];
    writeFileSync(cp, JSON.stringify(cfg, null, 2) + '\n');
  }
  const key = file.replace(/\.html$/, '');
  const rd = meta.readings?.[key] || {};
  const direction = { version: versionId, file, screen: screenOf(meta, screensOf(dir)), nom: rd.nom || '', famille: rd.famille || '', these: rd.these || '', fonts: fonts.map(f => f.family), changed, added, at: new Date().toISOString() };
  writeFileSync(join(dir, 'direction.json'), JSON.stringify(direction, null, 2) + '\n');
  if (!meta.adopted) adoptProposal(dir, versionId, file);
  await buildTokens(dir);
  return direction;
}

/** Annule la dernière direction : remet les tokens sauvegardés dans sa version. */
export async function revertDirection(dir) {
  const d = readJson(join(dir, 'direction.json'), null);
  const backup = d && join(dir, 'versions', d.version, 'tokens.avant.json');
  if (!backup || !existsSync(backup)) throw new Error('Aucune direction à annuler.');
  copyFileSync(backup, join(dir, 'tokens.json'));
  writeFileSync(join(dir, 'direction.json'), JSON.stringify({ revertedFrom: d, at: new Date().toISOString() }, null, 2) + '\n');
  await buildTokens(dir);
  return d;
}

const firstParagraph = md => String(md || '').replace(/<!--[\s\S]*?-->/g, '').split('\n')
  .filter(l => l.trim() && !/^#|^>|^[-*]\s*$|^\s*[-*]\s*[^:]+:\s*$/.test(l.trim()) && !/_[^_]+_/.test(l)).slice(0, 3).join(' ').slice(0, 400);

/** Tout ce que la vue projet affiche, prêt à rendre. */
export function projectSummary(dir) {
  const cfg = readConfig(dir);
  const read = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '';
  const tokens = readJson(join(dir, 'tokens.json'), {});
  const direction = readJson(join(dir, 'direction.json'), null);
  const tokensDefault = tokensAreTemplate(dir);
  const byScreen = versionsByScreen(dir);
  const planned = screensOf(dir);
  // Un prototype complet couvre plusieurs écrans du parcours (meta.covers) : ils ne sont plus « à explorer ».
  const covered = new Map();
  for (const v of listVersions(dir)) for (const name of v.covers || []) if (!covered.has(name)) covered.set(name, v.id);
  const screens = [
    ...planned.map(s => ({ screen: s.name, ...(byScreen.find(g => g.screen === s.name) || { versions: [], final: null }) })),
    ...byScreen.filter(g => !planned.some(s => s.name === g.screen)),
  ].map(g => ({ ...g, status: g.final ? 'choisi' : g.versions.length ? 'en cours' : covered.has(g.screen) ? 'couvert' : 'à explorer', ...(covered.has(g.screen) ? { coveredBy: covered.get(g.screen) } : {}) }));
  const refs = (readRefs(dir).refs || []).filter(r => verdictOf(r) !== 'avoid');
  const keyRefs = refs.filter(r => (r.patterns || []).length).slice(0, 6).map(r => ({ id: r.id, title: r.title, product: r.product, screen: r.screen, image: r.image, pattern: r.patterns[0] }));
  const fam = direction?.famille ? findFamily(direction.famille) : null;
  const palette = Object.entries(tokens.color || {}).filter(([, v]) => typeof v?.$value === 'string' && v.$value.startsWith('#')).map(([k, v]) => ({ name: k, hex: v.$value }));

  const todo = [];
  if (tokensDefault) todo.push('Choisir la direction du projet : adopte une proposition puis « En faire la direction du projet » (les couleurs et la typo sont encore celles par défaut).');
  for (const s of screens) {
    if (s.status === 'à explorer') todo.push(`Explorer l'écran « ${s.screen} » (aucune comparaison).`);
    else if (s.status === 'en cours') {
      const open = s.versions.reduce((n, v) => n + v.undecided.length, 0);
      todo.push(`Choisir la version finale de « ${s.screen} »${open ? ` (${open} proposition${open > 1 ? 's' : ''} sans verdict)` : ''}.`);
    }
  }
  if (!listComponents(dir).length) todo.push('Extraire les composants de la direction retenue (getdesign components) pour les voir dans l\'onglet Composants.');
  if (!refs.length) todo.push('Constituer le moodboard (/design-research).');

  return {
    name: cfg.name || 'Projet',
    vision: firstParagraph(read('vision.md')) || firstParagraph(read('brief.md')),
    direction: direction?.version ? { ...direction, familleNom: fam?.name || direction.famille || '' } : null,
    tokensDefault,
    palette,
    fonts: Object.fromEntries(Object.entries(tokens.font || {}).map(([k, v]) => [k, String(v.$value || '').split(',')[0].replace(/"/g, '')])),
    screens,
    keyRefs,
    components: listComponents(dir).map(c => c.name),
    todo,
  };
}
