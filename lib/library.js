// Bibliothèque partagée entre projets : familles de design (règles par type) et références validées.
//
// Pourquoi des familles : le design est subjectif. Plutôt qu'un goût unique imposé à tous les projets,
// getdesign connaît plusieurs types de design (minimal, éditorial, brutaliste…), chacun avec ses
// principes, ses signatures et ses pièges. Chaque lecture choisit librement sa famille ; les règles
// de cette famille ne servent qu'ensuite, comme garde-fous pendant le rendu.
//
// Emplacement : ~/.getdesign/library (ou $GETDESIGN_HOME/library).
//   families/<id>.md   familles ajoutées ou surchargées par l'utilisateur (même id = remplace celle livrée)
//   refs.json          références validées { refs: [...] }
//   images/            leurs images
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readJson } from './context.js';
import { readRefs, writeRefs, newId } from './importer.js';

const BUILTIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'template', 'library', 'families');

export const libraryHome = () => join(process.env.GETDESIGN_HOME || join(homedir(), '.getdesign'), 'library');

export const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Lit un fichier de famille : front matter (name, id, resume) + corps Markdown. */
export function parseFamily(text, file = '') {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const head = {};
  if (m) for (const line of m[1].split('\n')) { const kv = line.match(/^(\w+):\s*(.*)$/); if (kv) head[kv[1]] = kv[2].trim(); }
  const body = (m ? m[2] : text).trim();
  const id = slugify(head.id || head.name || basename(file, '.md'));
  return { id, name: head.name || id, resume: head.resume || '', body };
}

/** Toutes les familles : celles livrées, puis celles de l'utilisateur (qui remplacent ou complètent). */
export function listFamilies() {
  const out = new Map();
  for (const [root, custom] of [[BUILTIN, false], [join(libraryHome(), 'families'), true]]) {
    if (!existsSync(root)) continue;
    for (const f of readdirSync(root).filter(f => f.endsWith('.md')).sort()) {
      const fam = parseFamily(readFileSync(join(root, f), 'utf8'), f);
      out.set(fam.id, { ...fam, custom, path: join(root, f) });
    }
  }
  return [...out.values()];
}

/** Retrouve une famille par id, nom, ou valeur libre d'une lecture (« éditorial », « autre : rétro »…). */
export function findFamily(value, families = listFamilies()) {
  const s = slugify(String(value || '').replace(/^autre\s*:?\s*/i, ''));
  if (!s) return null;
  return families.find(f => f.id === s || slugify(f.name) === s)
    || families.find(f => s.startsWith(f.id) || f.id.startsWith(s) || s.includes(f.id))
    || null;
}

/** Catalogue court envoyé aux lectures : des options, pas une consigne. */
export function familyCatalogue(families = listFamilies()) {
  return families.map(f => `- \`${f.id}\` · ${f.name} : ${f.resume}`).join('\n');
}

/** Crée ou remplace une famille de l'utilisateur. */
export function saveFamily({ id, name, resume = '', body = '' }) {
  const fid = slugify(id || name);
  if (!fid) throw new Error('Nom de famille vide.');
  const dir = join(libraryHome(), 'families');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${fid}.md`);
  writeFileSync(file, `---\nname: ${name || fid}\nid: ${fid}\nresume: ${resume}\n---\n${body.trim()}\n`);
  return { id: fid, path: file };
}

/* ---------- Références validées ---------- */

const refsFile = () => join(libraryHome(), 'refs.json');
export const readLibrary = () => readJson(refsFile(), { refs: [] });
function writeLibrary(d) {
  mkdirSync(libraryHome(), { recursive: true });
  writeFileSync(refsFile(), JSON.stringify(d, null, 2) + '\n');
}

const KINDS = ['screen', 'pattern', 'palette', 'type', 'motion', 'component', 'imagery'];

/** Ajoute une référence à la bibliothèque. image : chemin d'un fichier à copier. */
export function addToLibrary({ family, image, ...fields }) {
  const fam = findFamily(family);
  if (!fam) throw new Error(`Famille inconnue : « ${family} ». Familles : ${listFamilies().map(f => f.id).join(', ')} (ou crée la tienne : getdesign library family <nom>)`);
  const id = newId();
  const ref = { id, family: fam.id, kind: KINDS.includes(fields.kind) ? fields.kind : 'screen', addedAt: new Date().toISOString() };
  for (const k of ['title', 'screen', 'product', 'url', 'note', 'source']) if (fields[k]) ref[k] = String(fields[k]);
  if (Array.isArray(fields.patterns) && fields.patterns.length) ref.patterns = fields.patterns.map(String);
  if (Array.isArray(fields.colors) && fields.colors.length) ref.colors = fields.colors;
  if (fields.from) ref.from = fields.from;
  if (image && existsSync(image)) {
    mkdirSync(join(libraryHome(), 'images'), { recursive: true });
    const name = `${id}${extname(image).toLowerCase() || '.png'}`;
    copyFileSync(image, join(libraryHome(), 'images', name));
    ref.image = `images/${name}`;
  }
  const d = readLibrary();
  d.refs = [ref, ...(d.refs || [])];
  writeLibrary(d);
  return ref;
}

/** Références de la bibliothèque, filtrées par famille et/ou écran. */
export function libraryRefs({ family, screen, kind } = {}) {
  const fam = family ? findFamily(family)?.id || slugify(family) : null;
  const scr = screen ? slugify(screen) : null;
  return (readLibrary().refs || []).filter(r =>
    (!fam || r.family === fam) && (!kind || r.kind === kind) && (!scr || slugify(r.screen).includes(scr) || scr.includes(slugify(r.screen) || '§')));
}

export function removeFromLibrary(id) {
  const d = readLibrary();
  const hit = (d.refs || []).filter(r => r.id === id || r.id.startsWith(id));
  if (hit.length !== 1) throw new Error(hit.length ? `Id ambigu : ${hit.map(r => r.id).join(', ')}` : `Référence introuvable dans la bibliothèque : ${id}`);
  d.refs = d.refs.filter(r => r !== hit[0]);
  writeLibrary(d);
  return hit[0];
}

/** Promeut une référence du moodboard du projet dans la bibliothèque. */
export function promoteRef(dir, refId, { family, kind } = {}) {
  const refs = readRefs(dir).refs || [];
  const hits = refs.filter(r => r.id === refId || r.id.startsWith(refId));
  if (hits.length !== 1) throw new Error(hits.length ? `Id ambigu : ${hits.map(r => r.id).join(', ')}` : `Référence introuvable dans le moodboard : ${refId}`);
  const r = hits[0];
  return addToLibrary({
    family, kind: kind || (r.kind === 'color' ? 'palette' : r.kind && KINDS.includes(r.kind) ? r.kind : 'screen'),
    title: r.title, screen: r.screen, product: r.product, url: r.url, note: [r.keep, r.note].filter(Boolean).join(' · '),
    patterns: r.patterns, colors: r.colors, image: r.image ? join(dir, 'moodboard', r.image) : undefined,
    from: { project: basename(dirname(dir)), ref: r.id },
  });
}

/** Garde une proposition d'une comparaison (capture + lecture) comme référence de sa famille. */
export function saveProposal(dir, versionId, file, { family, note = '', screen } = {}) {
  const vdir = join(dir, 'versions', versionId);
  const meta = readJson(join(vdir, 'meta.json'), null);
  if (!meta) throw new Error(`Version introuvable : ${versionId}`);
  const key = file.replace(/\.html$/, '');
  const rd = meta.readings?.[key] || {};
  const fam = family || rd.famille;
  if (!fam) throw new Error('Précise la famille de design (--family), la lecture n\'en indique pas.');
  const png = join(vdir, `${key}.png`);
  const palette = rd.palette && typeof rd.palette === 'object'
    ? Object.values(rd.palette).map(v => String(v).match(/#[0-9a-f]{6}/i)?.[0]).filter(Boolean).slice(0, 6).map(hex => ({ hex: hex.toUpperCase(), share: 0 }))
    : [];
  return addToLibrary({
    family: fam, kind: 'screen', screen: screen || meta.label || '', title: rd.nom || `${key} · ${meta.task?.slice(0, 60) || versionId}`,
    note: [rd.these, note, meta.feedback?.[`${key}.html`]?.reason].filter(Boolean).join(' · '),
    patterns: [rd.structure?.archetype && `Structure : ${rd.structure.archetype}`, rd.signature && `Signature : ${rd.signature}`, rd.typographie?.titres && `Titres : ${rd.typographie.titres}`].filter(Boolean),
    colors: palette, image: existsSync(png) ? png : undefined,
    from: { project: basename(dirname(dir)), version: versionId, file: `${key}.html` },
  });
}

/** Copie des références de la bibliothèque dans le moodboard du projet (verdict « à suivre »). */
export function useInProject(dir, { ids = [], family, screen } = {}) {
  const pick = ids.length ? (readLibrary().refs || []).filter(r => ids.some(i => r.id === i || r.id.startsWith(i))) : libraryRefs({ family, screen });
  const d = readRefs(dir);
  const have = new Set((d.refs || []).map(r => r.libraryId).filter(Boolean));
  const added = [];
  for (const r of pick) {
    if (have.has(r.id)) continue;
    const ref = { id: newId(), libraryId: r.id, title: r.title || '', url: r.url || '', source: 'bibliothèque', note: r.note || '', keep: '', avoid: '', tags: ['bibliothèque', r.family], kind: r.kind === 'palette' ? 'color' : 'screen', verdict: 'keep', via: 'bibliothèque', addedAt: new Date().toISOString() };
    for (const k of ['screen', 'product', 'patterns', 'colors']) if (r[k]) ref[k] = r[k];
    if (r.image && existsSync(join(libraryHome(), r.image))) {
      mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
      const name = `${ref.id}${extname(r.image)}`;
      copyFileSync(join(libraryHome(), r.image), join(dir, 'moodboard', 'images', name));
      ref.image = `images/${name}`;
    }
    added.push(ref);
  }
  d.refs = [...added, ...(d.refs || [])];
  if (added.length) writeRefs(dir, d);
  return added;
}

/**
 * Garde-fous d'une famille pour le rendu : ses règles + ses références validées (texte et images).
 * Présentés comme des garde-fous du type choisi, pas comme un gabarit à copier.
 */
export function familyGuidance(value, { screen, maxRefs = 6, maxImages = 2 } = {}) {
  const fam = findFamily(value);
  if (!fam) return { text: '', images: [] };
  const all = libraryRefs({ family: fam.id });
  const scr = screen ? slugify(screen) : '';
  const refs = [...all].sort((a, b) => Number(!!scr && slugify(b.screen).includes(scr)) - Number(!!scr && slugify(a.screen).includes(scr))).slice(0, maxRefs);
  const lines = refs.map(r => `- ${r.title || r.id}${r.product ? ` · ${r.product}` : ''}${r.screen ? ` · écran ${r.screen}` : ''}${r.note ? ` : ${r.note}` : ''}${(r.patterns || []).map(p => `\n  · ${p}`).join('')}`);
  const text = `## Famille choisie : ${fam.name}\n\nCe sont les garde-fous de ce type de design, pas un gabarit : ta lecture reste maîtresse.\n\n${fam.body}` +
    (lines.length ? `\n\n### Références validées de cette famille (autres projets)\n\n${lines.join('\n')}` : '');
  const images = refs.filter(r => r.image && /\.(png|jpe?g|webp|gif)$/i.test(r.image) && existsSync(join(libraryHome(), r.image))).slice(0, maxImages)
    .map(r => ({ mime: /\.png$/i.test(r.image) ? 'image/png' : /\.webp$/i.test(r.image) ? 'image/webp' : /\.gif$/i.test(r.image) ? 'image/gif' : 'image/jpeg', data: readFileSync(join(libraryHome(), r.image)).toString('base64'), label: `Référence validée (${fam.name}) : ${r.title || r.id}` }));
  return { family: fam, text, images };
}
