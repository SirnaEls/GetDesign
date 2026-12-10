// Anti-convergence : getdesign ne doit pas recycler ses meilleures idées d'un projet à l'autre.
//
//   - Chaque concept (design/concept.md) est retenu dans ~/.getdesign/concepts.json (idée, territoire, moment
//     signature : le texte seulement, rien d'autre du projet). `getdesign concept check` compare le concept
//     courant à ceux des AUTRES projets : mots et expressions partagés, similarité. Au-delà du seuil, il le dit.
//   - Clichés du sujet : selon le domaine lu dans le brief (religion, méditation, finance…), il cherche dans le
//     concept (hors « version à battre » et « ce qu'on s'interdit ») et dans la palette des tokens la première
//     image qui vient pour ce domaine (ex : or, vert et motifs géométriques pour une app religieuse).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { libraryHome } from './library.js';
import { flatten, resolveAliases } from './tokens.js';
import { parseColor } from './lint.js';
import { listProjects, designDirOf } from './projects.js';

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STOP = new Set('avec dans pour sans plus mais comme tout tous toute toutes elle elles nous vous leur leurs cette ces celui celle sont etre avoir fait faire font quand alors donc ainsi aussi tres bien peut chaque entre apres avant depuis encore jamais toujours rien autre autres meme memes quelque quelques sous vers chez dont parce qu qui que quoi une des les aux est son ses sur par pas ont the and with from that this into your what ecran ecrans utilisateur utilisateurs app application produit moment idee interface design version page'.split(' '));

/** Sections d'un concept.md : { titre normalisé : texte }. */
export function conceptSections(md = '') {
  const out = {};
  let cur = '_';
  for (const line of String(md).split('\n')) {
    const h = line.match(/^##\s+(.+)/);
    if (h) { cur = norm(h[1]).replace(/[^a-z ]/g, '').trim(); out[cur] = ''; continue; }
    if (/^>|^_[^_]*_\s*$/.test(line.trim())) continue;
    out[cur] = (out[cur] || '') + line + '\n';
  }
  return out;
}

/** Le texte qui porte l'idée (sans la version à battre ni les interdits, qui citent justement les clichés). */
export function conceptCore(md = '') {
  const s = conceptSections(md);
  return Object.entries(s).filter(([k]) => !/battre|interdit|qualites/.test(k)).map(([, v]) => v).join('\n').trim();
}

const words = text => norm(text).replace(/[^a-z0-9\s'-]/g, ' ').split(/[\s'-]+/).filter(w => w.length >= 4 && !STOP.has(w));
const bigrams = list => new Set(list.slice(1).map((w, i) => `${list[i]} ${w}`));

/** Similarité de deux textes de concept : Jaccard des mots + expressions de deux mots partagées. */
export function conceptSimilarity(a, b) {
  const wa = words(a), wb = words(b);
  const A = new Set(wa), B = new Set(wb);
  const inter = [...A].filter(w => B.has(w));
  const jac = inter.length / Math.max(1, new Set([...A, ...B]).size);
  const ba = bigrams(wa), bb = bigrams(wb);
  const phrases = [...ba].filter(x => bb.has(x));
  return { score: Math.round(Math.min(1, jac + phrases.length * 0.04) * 100) / 100, shared: inter.slice(0, 12), phrases: phrases.slice(0, 8) };
}

const registryPath = () => join(libraryHome(), '..', 'concepts.json');
export const readConcepts = () => { try { return JSON.parse(readFileSync(registryPath(), 'utf8')).concepts || []; } catch { return []; } };

/** Retient le concept de ce projet (remplace l'entrée précédente du même projet). */
export function rememberConcept(dir, { name } = {}) {
  const md = existsSync(join(dir, 'concept.md')) ? readFileSync(join(dir, 'concept.md'), 'utf8') : '';
  const core = conceptCore(md);
  if (words(core).length < 8) return null;
  const root = resolve(dir);
  const list = readConcepts().filter(c => c.root !== root);
  const entry = { root, name: name || '', idea: (conceptSections(md)[Object.keys(conceptSections(md)).find(k => /idee/.test(k))] || '').trim().slice(0, 300), text: core.slice(0, 4000), at: new Date().toISOString() };
  list.push(entry);
  mkdirSync(dirname(registryPath()), { recursive: true });
  writeFileSync(registryPath(), JSON.stringify({ concepts: list }, null, 2) + '\n');
  return entry;
}

// Domaine → clichés (mots du concept, teintes de la palette).
export const SUBJECT_CLICHES = [
  { domain: 'religion / spiritualité', match: /\b(coran|quran|islam|musulman|priere|mosquee|sourate|verset|dhikr|ramadan|bible|eglise|chretien|evangile|torah|synagogue|spirituel|religieu)/,
    words: /\b(feuille d.or|(?:accents?|couleur|teinte|filets?|touches?|reflets?) (?:d.)?or|dore|doree|dorure|gold|golden|vert (emeraude|mosquee)|emeraude|motifs? geometriques?|geometrie sacree|arabesques?|zelliges?|mosaiques?|croissants?|lanternes?|calligraphie en fond|vitraux|bougies?)\b/,
    hues: [{ name: 'or / doré', h: [35, 55], s: 0.35, l: [0.3, 0.75] }, { name: 'vert émeraude', h: [130, 175], s: 0.3, l: [0.15, 0.6] }] },
  { domain: 'méditation / bien-être / sommeil', match: /\b(meditation|mediter|sommeil|respiration|relaxation|bien-etre|bienetre|yoga|pleine conscience|mindful)/,
    words: /\b(lotus|degrades? pastel|pastels?|vagues?|coucher de soleil|galets?|bulles?|nuages?|feuilles?)\b/,
    hues: [{ name: 'lavande pastel', h: [250, 290], s: 0.25, l: [0.7, 0.92] }] },
  { domain: 'finance / argent', match: /\b(banque|bancaire|budget|depenses?|finance|crypto|investi|epargne|portefeuille|paiement)/,
    words: /\b(bleu marine|neon|pieces?|billets?|graphiques? en hausse|fleches? vertes?|tirelire|lingots?)\b/,
    hues: [{ name: 'bleu marine', h: [210, 235], s: 0.4, l: [0.12, 0.35] }] },
  { domain: 'santé / médical', match: /\b(sante|medecin|medical|clinique|patient|pharmacie|soin)/,
    words: /\b(croix|stethoscope|bleu ciel|blouse|coeur battant|pilules?)\b/, hues: [{ name: 'bleu ciel médical', h: [190, 210], s: 0.45, l: [0.5, 0.8] }] },
  { domain: 'cuisine / food', match: /\b(recettes?|cuisine|restaurant|repas|food|plats?)\b/,
    words: /\b(vue de dessus|planche en bois|bois|ardoise|tablier|toque)\b/, hues: [] },
  { domain: 'musique / audio', match: /\b(musique|playlist|podcast|audio|artiste|album)\b/,
    words: /\b(ondes? sonores?|egaliseur|vinyles?|neon violet|casque)\b/, hues: [] },
  { domain: 'sport / fitness', match: /\b(sport|fitness|entrainement|course a pied|musculation|workout)/,
    words: /\b(flammes?|fluo|vert fluo|orange fluo|eclairs?)\b/, hues: [{ name: 'vert fluo', h: [75, 110], s: 0.7, l: [0.45, 0.65] }] },
];

const hsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return { h: (h + 360) % 360, s, l };
};

/** Clichés du sujet présents dans le concept et la palette. */
export function subjectCliches({ brief = '', concept = '', tokens = {} } = {}) {
  const context = norm(`${brief}\n${concept}`);
  const core = norm(conceptCore(concept));
  const out = [];
  for (const d of SUBJECT_CLICHES) {
    if (!d.match.test(context)) continue;
    const hits = [...new Set((core.match(new RegExp(d.words.source, 'g')) || []).map(x => x.trim()))];
    if (hits.length) out.push({ domain: d.domain, where: 'concept', found: hits });
    const colors = Object.entries((() => { try { return resolveAliases(flatten(tokens)); } catch { return flatten(tokens); } })())
      .filter(([k]) => k.startsWith('color.')).map(([k, v]) => [k, parseColor(v)]).filter(([, c]) => c);
    for (const hue of d.hues) {
      const keys = colors.filter(([, c]) => { const x = hsl(c); return x.h >= hue.h[0] && x.h <= hue.h[1] && x.s >= hue.s && x.l >= hue.l[0] && x.l <= hue.l[1]; }).map(([k]) => k);
      if (keys.length) out.push({ domain: d.domain, where: 'tokens', found: [`${hue.name} : ${keys.join(', ')}`] });
    }
  }
  return out;
}

/**
 * Contrôle de divergence du concept de ce projet.
 * @returns {{ok:boolean, empty:boolean, similar:object[], cliches:object[]}}
 */
export function conceptCheck(dir, { threshold = 0.22, remember = true, name } = {}) {
  const read = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '';
  const md = read('concept.md');
  const core = conceptCore(md);
  const empty = words(core).length < 8;
  const root = resolve(dir);
  // Concepts retenus + ceux des projets du Studio (lus à jour), sans doublon.
  const known = readConcepts().filter(c => c.root !== root);
  try {
    for (const p of listProjects()) {
      const d = resolve(designDirOf(p));
      if (d === root || known.some(c => c.root === d)) continue;
      const t = conceptCore(existsSync(join(d, 'concept.md')) ? readFileSync(join(d, 'concept.md'), 'utf8') : '');
      if (words(t).length >= 8) known.push({ root: d, name: p.name || p.id, idea: '', text: t });
    }
  } catch {}
  const similar = empty ? [] : known.map(c => ({ name: c.name || c.root, root: c.root, idea: c.idea, ...conceptSimilarity(core, c.text) }))
    .filter(x => x.score >= threshold || x.phrases.length >= 3).sort((a, b) => b.score - a.score);
  let tokens = {};
  try { tokens = JSON.parse(read('tokens.json') || '{}'); } catch {}
  const cliches = subjectCliches({ brief: `${read('brief.md')}\n${read('vision.md')}`, concept: md, tokens });
  if (remember && !empty) rememberConcept(dir, { name });
  return { ok: !empty && !similar.length && !cliches.length, empty, similar, cliches };
}

export function formatConceptCheck(r) {
  if (r.empty) return '· concept.md est vide : lance /design-concept d\'abord.';
  const lines = [];
  if (!r.similar.length) lines.push('✓ Concept distinct de ceux déjà produits par getdesign sur tes autres projets.');
  for (const s of r.similar) lines.push(`⚠ Proche du concept de « ${s.name} » (similarité ${Math.round(s.score * 100)} %)${s.idea ? ` : ${s.idea.replace(/\s+/g, ' ').slice(0, 140)}` : ''}\n    mots partagés : ${s.shared.join(', ')}${s.phrases.length ? `\n    expressions : ${s.phrases.join(' · ')}` : ''}`);
  if (!r.cliches.length) lines.push('✓ Aucun cliché du sujet repéré dans le concept ni dans la palette.');
  for (const c of r.cliches) lines.push(`⚠ Cliché du sujet (${c.domain}) dans ${c.where === 'tokens' ? 'la palette des tokens' : 'le concept'} : ${c.found.join(', ')}`);
  if (!r.ok) lines.push('\nChange l\'idée, pas seulement les mots : pars du brief, pas d\'un concept déjà vu.');
  return lines.join('\n');
}
