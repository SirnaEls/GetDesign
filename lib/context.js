import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';

export const DOC_FILES = [
  { key: 'brief', file: 'brief.md', title: 'Brief' },
  { key: 'vision', file: 'vision.md', title: 'Vision & DA' },
  { key: 'specs', file: 'cahier-des-charges.md', title: 'Cahier des charges' },
  { key: 'journeys', file: 'parcours.md', title: 'Parcours utilisateurs' },
  { key: 'rules', file: 'rules.md', title: 'Règles du design system' },
];

export const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif']);

/** Remonte depuis cwd jusqu'à trouver un dossier design/ contenant tokens.json. */
export function findDesignDir(start) {
  let cur = start;
  while (true) {
    if (existsSync(join(cur, 'tokens.json')) && existsSync(join(cur, 'rules.md'))) return cur;
    const d = join(cur, 'design');
    if (existsSync(join(d, 'tokens.json'))) return d;
    const parent = dirname(cur);
    if (parent === cur) throw new Error('Aucun dossier design/ trouvé. Lance d\'abord : getdesign init');
    cur = parent;
  }
}

/** Charge un .env (racine du projet ou design/) sans écraser l'environnement. */
export function loadEnv(designDir) {
  for (const p of [join(dirname(designDir), '.env'), join(dirname(designDir), '.env.local'), join(designDir, '.env')]) {
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]]) continue;
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const readText = p => (existsSync(p) ? readFileSync(p, 'utf8') : '');
export const readJson = (p, fallback) => {
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; }
};

export function readConfig(dir) {
  return readJson(join(dir, 'design.config.json'), {});
}

export function listVersions(dir) {
  const vdir = join(dir, 'versions');
  if (!existsSync(vdir)) return [];
  return readdirSync(vdir)
    .filter(n => statSync(join(vdir, n)).isDirectory())
    .map(n => {
      const meta = readJson(join(vdir, n, 'meta.json'), {});
      const files = readdirSync(join(vdir, n)).filter(f => f.endsWith('.html'));
      return { id: n, ...meta, files, judge: existsSync(join(vdir, n, 'judge.md')) ? readText(join(vdir, n, 'judge.md')) : '' };
    })
    .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id));
}

export function listComponents(dir) {
  const cdir = join(dir, 'components');
  if (!existsSync(cdir)) return [];
  return readdirSync(cdir).filter(f => f.endsWith('.html')).sort()
    .map(f => ({ file: f, name: basename(f, '.html') }));
}

export function listBrand(dir) {
  const bdir = join(dir, 'brand');
  if (!existsSync(bdir)) return [];
  return readdirSync(bdir).filter(f => IMAGE_EXT.has(extname(f).toLowerCase())).sort();
}

/** Tout le dossier design, sous forme d'objet (pour le Studio). */
export function readDesign(dir) {
  const docs = {};
  for (const d of DOC_FILES) docs[d.key] = { title: d.title, file: d.file, content: readText(join(dir, d.file)) };
  return {
    config: readConfig(dir),
    docs,
    tokens: readJson(join(dir, 'tokens.json'), {}),
    moodboard: readJson(join(dir, 'moodboard', 'refs.json'), { refs: [] }),
    moodboardAnalysis: readText(join(dir, 'moodboard', 'analysis.md')),
    brand: listBrand(dir),
    components: listComponents(dir),
    versions: listVersions(dir),
  };
}

/** Contexte texte envoyé aux modèles : c'est la "mémoire design" du projet. */
export function buildContext(dir) {
  const d = readDesign(dir);
  const parts = [];
  for (const { key, title } of DOC_FILES) {
    const c = d.docs[key].content.trim();
    if (c) parts.push(`## ${title}\n\n${c}`);
  }
  if (d.moodboardAnalysis.trim()) parts.push(`## Analyse du moodboard\n\n${d.moodboardAnalysis.trim()}`);
  const refs = (d.moodboard.refs || []).filter(r => r.note || r.keep || r.avoid || r.colors?.length);
  if (refs.length) {
    parts.push('## Références (moodboard)\n\n' + refs.map(r =>
      `- ${r.title || r.url || r.image}${r.source ? ` (${r.source})` : ''}` +
      (r.colors?.length ? `\n  Couleurs : ${r.colors.slice(0, 6).map(c => `${c.hex}${c.accent ? ' accent' : ` ${c.share} %`}`).join(', ')}` : '') +
      (r.note ? `\n  Note : ${r.note}` : '') +
      (r.keep ? `\n  À garder : ${r.keep}` : '') +
      (r.avoid ? `\n  À éviter : ${r.avoid}` : '')).join('\n'));
  }
  const css = readText(join(dir, 'build', 'tokens.css'));
  parts.push('## Tokens (source de vérité)\n\n```json\n' + JSON.stringify(d.tokens, null, 2) + '\n```' +
    (css ? '\n\nVariables CSS générées :\n```css\n' + css + '\n```' : ''));
  return parts.join('\n\n---\n\n');
}

/** Images du moodboard à joindre aux appels modèles (max n, ≤ 4 Mo chacune, pas de SVG). */
export function moodboardImages(dir, max = 6) {
  const d = readJson(join(dir, 'moodboard', 'refs.json'), { refs: [] });
  const out = [];
  for (const r of d.refs || []) {
    if (!r.image || out.length >= max) continue;
    const p = join(dir, 'moodboard', r.image);
    const ext = extname(p).toLowerCase();
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[ext];
    if (!mime || !existsSync(p) || statSync(p).size > 4_000_000) continue;
    out.push({ mime, data: readFileSync(p).toString('base64'), label: r.title || r.image });
  }
  return out;
}
