// Banc d'essai : getdesign fait-il mieux qu'un prompt à froid ?
//
// Pour chaque modèle, deux rendus de la même demande :
//   - getdesign : sa proposition dans une comparaison (lancée pour l'occasion, ou --version existante) ;
//   - à froid : le même modèle, la même demande et la description du produit (brief), sans rien d'autre
//     (ni références, ni règles, ni goût, ni lecture préalable, ni critique).
// Les deux sont rangés sous A et B au hasard dans design/bench/<id>/<modèle>/. Le Studio ne montre
// pas l'origine avant le vote. Le score cumulé du projet est dans design/bench/score.json.
import { mkdirSync, writeFileSync, existsSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, findVersion, captureFiles, viewportFor, generationOptions } from './compare.js';
import { readConfig, readJson, loadEnv } from './context.js';
import { generate, extractHtml, DEFAULT_MODELS, PROVIDERS, availableProviders, modelFor } from './models.js';

const COLD_SYSTEM = `Tu es un excellent designer UI. Réponds par un seul fichier HTML autonome (CSS inclus) dans un bloc \`\`\`html.`;

const benchRoot = dir => join(dir, 'bench');
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Prompt à froid : la demande, et la description du produit si elle existe (comme on l'écrirait soi-même). */
export function coldPrompt(dir, task, { bare = false } = {}) {
  const brief = !bare && existsSync(join(dir, 'brief.md')) ? readFileSync(join(dir, 'brief.md'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim() : '';
  return brief ? `${brief}\n\n${task}` : task;
}

/**
 * @param {{only?: string[], version?: string, bare?: boolean, capture?: boolean, random?: () => number, log?: Function}} opts
 */
export async function runBench(dir, task, { only, version, bare = false, capture = true, random = Math.random, log = () => {}, compareOptions = {} } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  let vid = version ? findVersion(dir, version) : null;
  if (!vid) {
    if (!task?.trim()) throw new Error('Donne une demande (ou --version d\'une comparaison existante).');
    log('→ Côté getdesign : comparaison complète');
    vid = (await compare(dir, task, { only, capture, log, ...compareOptions })).id;
  }
  const vdir = join(dir, 'versions', vid);
  const vmeta = readJson(join(vdir, 'meta.json'), {});
  const theTask = task?.trim() || vmeta.task;
  const ready = availableProviders();
  // Côté getdesign, une proposition par modèle : la sienne (ancien format), sinon, parmi ses directions
  // (gemini-1, gemini-2…), le choix final, puis une gardée, puis la première rendue.
  const fb = vmeta.feedback || {};
  const sourceOf = p => {
    if (existsSync(join(vdir, `${p}.html`))) return `${p}.html`;
    const mine = (vmeta.slots || []).filter(s => s.provider === p).map(s => `${s.id}.html`).filter(f => existsSync(join(vdir, f)));
    return mine.find(f => vmeta.adopted === f) || mine.find(f => fb[f]?.verdict === 'keep') || mine.find(f => fb[f]?.verdict !== 'reject') || null;
  };
  const providers = Object.keys(PROVIDERS).filter(p => (!only?.length || only.includes(p)) && ready.includes(p) && sourceOf(p));
  if (!providers.length) throw new Error(`Aucune proposition utilisable dans ${vid} pour un modèle dont la clé est disponible.`);

  const id = `${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}-${slug(theTask) || 'bench'}`;
  const bdir = join(benchRoot(dir), id);
  mkdirSync(bdir, { recursive: true });
  const key = { pairs: {} };
  const meta = { task: theTask, version: vid, createdAt: new Date().toISOString(), bare, pairs: [], status: {}, sources: Object.fromEntries(providers.map(p => [p, sourceOf(p)])) };
  const save = () => { writeFileSync(join(bdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n'); writeFileSync(join(bdir, 'key.json'), JSON.stringify(key, null, 2) + '\n'); };
  save();

  await Promise.all(providers.map(async p => {
    meta.status[p] = 'running'; save();
    try {
      const text = await generate(p, { system: COLD_SYSTEM, prompt: coldPrompt(dir, theTask, { bare }), ...generationOptions(config, p, log), model: modelFor(p, 'render', models, config) });
      const cold = extractHtml(text);
      const pdir = join(bdir, p);
      mkdirSync(pdir, { recursive: true });
      const gdIsA = random() < 0.5;
      writeFileSync(join(pdir, gdIsA ? 'b.html' : 'a.html'), cold);
      copyFileSync(join(vdir, meta.sources[p]), join(pdir, gdIsA ? 'a.html' : 'b.html'));
      key.pairs[p] = { a: gdIsA ? 'getdesign' : 'froid', b: gdIsA ? 'froid' : 'getdesign' };
      meta.pairs.push(p);
      meta.status[p] = 'done';
      log(`✓ ${PROVIDERS[p].label} : rendu à froid prêt`);
    } catch (e) { meta.status[p] = 'error'; meta.errors = { ...(meta.errors || {}), [p]: e.message }; log(`✖ ${PROVIDERS[p].label} à froid : ${e.message}`); }
    save();
  }));

  if (capture) {
    const viewport = vmeta.captures?.viewport || viewportFor(theTask, config);
    for (const p of meta.pairs) await captureFiles(dir, `bench/${id}/${p}`, ['a.html', 'b.html'], viewport, log);
  }
  meta.pairs.sort();
  save();
  log(`✓ Banc d'essai ${id} : ${meta.pairs.length} paire(s). Vote à l'aveugle dans le Studio (onglet Banc d'essai) ou : getdesign bench vote ${id} <modèle> a|b|=`);
  return { id, dir: bdir, meta };
}

/** Liste des bancs, SANS l'origine des côtés tant qu'une paire n'a pas reçu de vote. */
export function listBenches(dir) {
  const root = benchRoot(dir);
  if (!existsSync(root)) return [];
  return readdirSync(root).filter(n => existsSync(join(root, n, 'meta.json'))).map(n => {
    const meta = readJson(join(root, n, 'meta.json'), {});
    const key = readJson(join(root, n, 'key.json'), { pairs: {} });
    const votes = meta.votes || {};
    const pairs = (meta.pairs || []).map(p => ({ provider: p, vote: votes[p] || null, ...(votes[p] ? { reveal: key.pairs[p] } : {}) }));
    return { id: n, task: meta.task, createdAt: meta.createdAt, version: meta.version, status: meta.status, errors: meta.errors, pairs };
  }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function findBench(dir, ref = 'latest') {
  const all = listBenches(dir);
  if (!all.length) throw new Error('Aucun banc d\'essai. Lance : getdesign bench "<demande>"');
  if (!ref || ref === 'latest') return all[0].id;
  const hits = all.filter(b => b.id === ref || b.id.startsWith(ref) || b.id.includes(ref));
  if (hits.length === 1) return hits[0].id;
  throw new Error(hits.length ? `Banc ambigu : ${hits.map(b => b.id).join(', ')}` : `Banc introuvable : ${ref}`);
}

/** Vote à l'aveugle : choice 'a', 'b' ou '=' (égalité). Renvoie l'origine révélée et le score à jour. */
export function vote(dir, benchRef, provider, choice, reason = '') {
  const id = findBench(dir, benchRef);
  const bdir = join(benchRoot(dir), id);
  const meta = readJson(join(bdir, 'meta.json'), {});
  const key = readJson(join(bdir, 'key.json'), { pairs: {} });
  if (!(meta.pairs || []).includes(provider)) throw new Error(`Pas de paire « ${provider} » dans ${id} (paires : ${(meta.pairs || []).join(', ')}).`);
  const c = String(choice).toLowerCase();
  if (!['a', 'b', '='].includes(c)) throw new Error('Vote : a, b ou = (égalité).');
  const winner = c === '=' ? 'egal' : key.pairs[provider][c];
  meta.votes = { ...(meta.votes || {}), [provider]: { choice: c, winner, reason: String(reason || '').slice(0, 400), at: new Date().toISOString() } };
  writeFileSync(join(bdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  return { id, provider, winner, reveal: key.pairs[provider], score: benchScore(dir) };
}

/** Score cumulé du projet : getdesign, froid, égalités, au total et par modèle. Écrit design/bench/score.json. */
export function benchScore(dir) {
  const score = { getdesign: 0, froid: 0, egal: 0, total: 0, parModele: {} };
  const root = benchRoot(dir);
  if (existsSync(root)) for (const n of readdirSync(root)) {
    const meta = readJson(join(root, n, 'meta.json'), null);
    for (const [p, v] of Object.entries(meta?.votes || {})) {
      score[v.winner] = (score[v.winner] || 0) + 1; score.total++;
      const m = score.parModele[p] ??= { getdesign: 0, froid: 0, egal: 0 };
      m[v.winner]++;
    }
  }
  score.tauxGetdesign = score.total ? Math.round((score.getdesign / score.total) * 100) : null;
  if (existsSync(root)) writeFileSync(join(root, 'score.json'), JSON.stringify(score, null, 2) + '\n');
  return score;
}
