import { archetypePack } from './archetype.js';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEnvFiles, inProjectScope } from './env.js';

const TEMPLATE_TOKENS = join(dirname(fileURLToPath(import.meta.url)), '..', 'template', 'design', 'tokens.json');

export const DOC_FILES = [
  { key: 'concept', file: 'concept.md', title: 'Concept (l\'idée, le moment signature, la version à battre)' },
  { key: 'brief', file: 'brief.md', title: 'Brief' },
  { key: 'vision', file: 'vision.md', title: 'Vision & DA' },
  { key: 'specs', file: 'cahier-des-charges.md', title: 'Cahier des charges' },
  { key: 'ux', file: 'ux.md', title: 'UX : utilisateurs, besoins, contextes d\'usage, hiérarchie' },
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

/** Charge un .env (racine du projet ou design/) sans écraser l'environnement.
 *  Dans le Studio (portée de projet active), ne touche pas à process.env : voir env.js. */
export function loadEnv(designDir) {
  if (inProjectScope()) return;
  for (const [k, v] of Object.entries(readEnvFiles(designDir))) if (!process.env[k]) process.env[k] = v;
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
      const all = readdirSync(join(vdir, n));
      const files = all.filter(f => f.endsWith('.html'));
      const frames = all.filter(f => /\.t\d{4}\.jpg$/.test(f)).sort();
      return { id: n, ...meta, files, frames, judge: existsSync(join(vdir, n, 'judge.md')) ? readText(join(vdir, n, 'judge.md')) : '' };
    })
    .sort((a, b) => (b.createdAt || b.id).localeCompare(a.createdAt || a.id));
}

// Exemples que les anciennes versions de getdesign init copiaient (bouton générique, logo getdesign) :
// ils ne disent rien de l'app, le Studio ne les montre pas.
const LEGACY = join(dirname(TEMPLATE_TOKENS), '..', 'legacy');
const isLegacyCopy = (dir, sub, file) => {
  const tpl = join(LEGACY, sub, file);
  try { return existsSync(tpl) && readFileSync(tpl, 'utf8') === readFileSync(join(dir, sub, file), 'utf8'); } catch { return false; }
};

/** Le composant est-il encore l'exemple livré par getdesign init (pas un composant de l'app) ? */
export const isTemplateComponent = (dir, file) => isLegacyCopy(dir, 'components', file);

export function listComponents(dir) {
  const cdir = join(dir, 'components');
  if (!existsSync(cdir)) return [];
  return readdirSync(cdir).filter(f => f.endsWith('.html')).sort()
    .filter(f => !isTemplateComponent(dir, f))
    .map(f => ({ file: f, name: basename(f, '.html') }));
}

/** Images de contenu réelles (photos, pochettes…) : design/assets/assets.json. */
export const listAssets = dir => readJson(join(dir, 'assets', 'assets.json'), { assets: [] }).assets || [];

/** Verdict d'une référence. Les anciennes références sans verdict qui n'ont qu'un « à éviter » sont des contre-exemples. */
export const verdictOf = r => r.verdict || (r.avoid && !r.keep ? 'avoid' : 'keep');

/** Les tokens sont-ils encore ceux du modèle livré par getdesign init (aucune direction choisie) ? */
export function tokensAreTemplate(dir) {
  const a = readJson(join(dir, 'tokens.json'), null), b = readJson(TEMPLATE_TOKENS, undefined);
  return !!a && JSON.stringify(a) === JSON.stringify(b);
}

export function listBrand(dir) {
  const bdir = join(dir, 'brand');
  if (!existsSync(bdir)) return [];
  return readdirSync(bdir).filter(f => IMAGE_EXT.has(extname(f).toLowerCase()) && !isLegacyCopy(dir, 'brand', f)).sort();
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
    assets: listAssets(dir),
    components: listComponents(dir),
    versions: listVersions(dir),
  };
}

const refLine = r => [
  `- **${r.title || r.url || r.image}**${r.product ? ` · ${r.product}` : ''}${r.screen ? ` · écran : ${r.screen}` : ''}${r.kind ? ` · ${r.kind}` : ''}${r.url ? ` (${r.url})` : ''}`,
  r.colors?.length ? `  Couleurs mesurées : ${r.colors.slice(0, 6).map(c => `${c.hex}${c.accent ? ' accent' : ` ${c.share} %`}`).join(', ')}` : '',
  ...(r.patterns || []).map(p => `  · Pattern : ${p}`),
  r.keep ? `  À garder : ${r.keep}` : '',
  r.avoid ? `  À éviter : ${r.avoid}` : '',
  r.note ? `  Note : ${r.note}` : '',
].filter(Boolean).join('\n');

/**
 * Contexte texte envoyé aux modèles : la "mémoire design" du projet.
 * Les références passent brutes (une par une, avec leurs patterns), groupées par écran : chaque modèle
 * fait sa propre lecture. La synthèse du moodboard n'est qu'une lecture possible, présentée comme telle.
 * @param {{tokensMode?: 'strict'|'open'}} opts open : les tokens sont provisoires, la proposition peut en redéfinir les valeurs.
 */
export function buildContext(dir, { tokensMode } = {}) {
  const d = readDesign(dir);
  const parts = [];
  for (const { key, title } of DOC_FILES) {
    const c = d.docs[key].content.trim();
    if (c) parts.push(`## ${title}\n\n${c}`);
  }
  // Noyau + archétype ACTIF seulement (jamais les autres) : la méthode et la direction artistique choisie.
  const pk = archetypePack(dir);
  if (pk.archetype || existsSync(join(dir, 'signatures.json'))) parts.push(pk.text);
  const refs = (d.moodboard.refs || []).filter(r => r.note || r.keep || r.avoid || r.colors?.length || r.patterns?.length);
  const keep = refs.filter(r => verdictOf(r) !== 'avoid'), avoid = refs.filter(r => verdictOf(r) === 'avoid');
  if (keep.length) {
    const groups = new Map();
    for (const r of keep) {
      const g = r.screen ? `Écran : ${r.screen}` : r.kind && r.kind !== 'screen' ? `Thème : ${r.kind}` : 'Autres';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(r);
    }
    parts.push('## Références retenues (brutes, une par une)\n\n' +
      [...groups].map(([g, rs]) => `### ${g}\n\n${rs.map(refLine).join('\n')}`).join('\n\n'));
  }
  if (avoid.length) parts.push('## Contre-exemples (ce qu\'on refuse)\n\n' + avoid.map(refLine).join('\n'));
  if (d.moodboardAnalysis.trim()) parts.push(`## Synthèse du moodboard (une lecture possible, pas une consigne)\n\n${d.moodboardAnalysis.trim()}`);
  if (d.assets.length) {
    parts.push('## Images de contenu disponibles\n\nDe vraies images à utiliser dans les propositions (chemin à mettre tel quel dans src) :\n' +
      d.assets.map(a => `- \`/design/assets/${a.file}\` : ${a.role}`).join('\n'));
  }
  const mode = tokensMode || (tokensAreTemplate(dir) ? 'open' : 'strict');
  const css = readText(join(dir, 'build', 'tokens.css'));
  parts.push((mode === 'open'
    ? '## Tokens (PROVISOIRES : aucune direction n\'a encore été choisie)\n\nCe sont les valeurs par défaut de l\'outil, pas des choix du projet. Garde les noms de variables, mais redéfinis leurs valeurs dans un bloc `:root { … }` de ta proposition selon ta lecture.'
    : '## Tokens (source de vérité)\n\nUtilise ces variables. Si ta lecture a besoin d\'un écart, redéfinis la variable dans un bloc `:root { … }` commenté `/* écart : raison */`, jamais une valeur en dur au milieu du CSS.') +
    '\n\n```json\n' + JSON.stringify(d.tokens, null, 2) + '\n```' +
    (css ? '\n\nVariables CSS générées :\n```css\n' + css + '\n```' : ''));
  return parts.join('\n\n---\n\n');
}

const words = s => new Set(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3));

/**
 * Images du moodboard à joindre aux appels modèles (max n, ≤ 4 Mo chacune, pas de SVG).
 * Jamais les contre-exemples ; d'abord les écrans qui correspondent à la demande, puis ceux qui ont des patterns.
 * Chaque image est légendée avec ce qu'on en retient.
 */
export function moodboardImages(dir, { max = 8, task = '' } = {}) {
  const d = readJson(join(dir, 'moodboard', 'refs.json'), { refs: [] });
  const want = words(task);
  const score = r => {
    const s = words(`${r.screen} ${(r.tags || []).join(' ')}`);
    return [...s].filter(w => want.has(w)).length * 3 + (r.kind === 'screen' ? 2 : 0) + ((r.patterns || []).length ? 1 : 0) + (r.keep ? 1 : 0);
  };
  const out = [];
  for (const r of (d.refs || []).filter(r => verdictOf(r) !== 'avoid').sort((a, b) => score(b) - score(a))) {
    if (!r.image || out.length >= max) continue;
    const p = join(dir, 'moodboard', r.image);
    const ext = extname(p).toLowerCase();
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }[ext];
    if (!mime || !existsSync(p) || statSync(p).size > 4_000_000) continue;
    const what = (r.patterns || [])[0] || r.keep || '';
    const label = `${r.title || r.image}${r.product ? ` (${r.product})` : ''}${r.screen ? `, écran ${r.screen}` : ''}${what ? `. À retenir : ${what.slice(0, 240)}` : ''}`;
    out.push({ mime, data: readFileSync(p).toString('base64'), label });
  }
  return out;
}

/**
 * Références « de niveau » : 2 ou 3 des meilleures images du moodboard, hors catégorie d'abord (verdict keep,
 * sites et écrans entiers). Elles ne donnent pas un style : elles fixent la barre d'exécution du critique.
 * @returns {{mime:string, data:string, label:string, path:string}[]}
 */
export function levelRefs(dir, { max = 3, bar = [] } = {}) {
  const d = readJson(join(dir, 'moodboard', 'refs.json'), { refs: [] });
  // Écrans d'apps publiées d'abord (la barre de niveau produit), puis hors catégorie : un écran d'app de haut
  // niveau dit au critique ce qu'est une app d'aujourd'hui ; un site éditorial lui dit la matière.
  const score = r => (r.store ? 8 : 0) + (r.circle === 'niveau' ? 7 : r.circle === 'hors-categorie' ? 6 : r.circle === 'domaine' ? 3 : r.circle === 'produit' ? 2 : 0)
    + (verdictOf(r) === 'keep' ? 3 : 0) + (['site', 'screen', 'layout'].includes(r.kind) ? 2 : 0) + (r.bank ? 1 : 0) + ((r.patterns || []).length ? 1 : 0);
  const out = [], products = new Set();
  let apps = 0;
  // Sans écran d'app ni référence « niveau » dans le moodboard, la banque fournit une capture de barre de niveau
  // (apps et sites du cercle « niveau ») : la critique a toujours un point de comparaison de haut niveau.
  const pool0 = (d.refs || []).filter(r => verdictOf(r) !== 'avoid' && r.image);
  if (!pool0.some(r => r.store || r.circle === 'niveau')) {
    const inBoard = new Set(pool0.map(r => r.bank).filter(Boolean));
    for (const b of bar.filter(b => !inBoard.has(b.id)).slice(0, 1)) {
      const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(b.path).toLowerCase()];
      if (mime && existsSync(b.path) && statSync(b.path).size <= 4_000_000) { out.push({ mime, data: readFileSync(b.path).toString('base64'), path: b.path, label: b.label }); apps++; }
    }
  }
  for (const r of (d.refs || []).filter(r => verdictOf(r) !== 'avoid' && r.image).sort((a, b) => score(b) - score(a))) {
    if (out.length >= max) break;
    if (r.store && (apps >= Math.max(1, max - 1) || products.has(r.product))) continue; // une capture par app, et une place pour un hors catégorie
    if (r.store) { apps++; products.add(r.product); }
    const p = join(dir, 'moodboard', r.image);
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(p).toLowerCase()];
    if (!mime || !existsSync(p) || statSync(p).size > 4_000_000) continue;
    out.push({ mime, data: readFileSync(p).toString('base64'), path: p, label: `${r.title || r.product || r.image}${r.store ? ` (app publiée, ${r.rating ? r.rating + '★' : r.store})` : r.circle ? ` (${r.circle})` : ''}` });
  }
  return out;
}
