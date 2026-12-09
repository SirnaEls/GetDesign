// Gemini seul : 3 directions du même modèle qui divergent quand même, coût estimé avant et mesuré après.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { compare, estimateCompare, planSlots, familyShortlist, tooClose, parseDivergence, fuse } from '../lib/compare.js';
import { priceOf, costOf, activeProviders, modelFor, DEFAULT_MODELS } from '../lib/models.js';
import { runBench } from '../lib/bench.js';
import { serve, sse, tempDesign } from './helpers.js';

const OTHER_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL'];

/** Fausse API Gemini : chaque lecture prend la 1re famille de sa liste courte, le juge de divergence trouve 1 et 3 trop proches. */
async function fakeGemini({ similar = 8 } = {}) {
  const calls = [];
  const api = await serve((req, e, res) => {
    const sys = e.body.systemInstruction.parts[0].text;
    const prompt = JSON.stringify(e.body.contents);
    const step = /Étape 1 sur 2/.test(sys) ? 'reading' : /VRAIMENT différentes/.test(sys) ? 'divergence' : /détecteur de banal/.test(sys) ? 'critic' : /CHOISIR/.test(sys) ? 'critique' : /combinaison qu'il a choisie/.test(sys) ? 'fuse' : 'render';
    calls.push({ step, prompt, sys, config: e.body.generationConfig, model: req.url.match(/models\/([^:]+)/)[1] });
    let text;
    if (step === 'reading') {
      const n = calls.filter(c => c.step === 'reading').length;
      const fam = prompt.match(/Ta famille de design[\s\S]*?`([a-z-]+)`/)?.[1] || 'minimal';
      const pal = [['#F4EFE6', '#B5452B'], ['#0E0E0E', '#D7FF3A'], ['#FFFFFF', '#1D4ED8']][n - 1] || ['#111111', '#EE0000'];
      text = '```json\n' + JSON.stringify({ nom: `Lecture ${n}`, famille: fam, these: 't', ancrages: [{ reference: `Ref ${n}`, ce_que_j_en_prends: 'x' }], structure: { archetype: ['liste éditoriale', 'grille de portraits', 'index alphabétique'][n - 1] || 'pile', de_haut_en_bas: ['a'] }, palette: { '--color-bg': pal[0], '--color-accent': pal[1] }, typographie: { titres: ['Fraunces 40px', 'Space Grotesk 32px', 'IBM Plex Sans 20px'][n - 1] || 'Inter' }, signature: `sig ${n}` }) + '\n```';
    } else if (step === 'divergence') {
      text = '```json\n' + JSON.stringify({ paires: [{ a: 'gemini-1', b: 'gemini-2', similarite: 3, pourquoi: '' }, { a: 'gemini-1', b: 'gemini-3', similarite: similar, pourquoi: 'même liste centrée' }, { a: 'gemini-2', b: 'gemini-3', similarite: 2, pourquoi: '' }] }) + '\n```';
    } else if (step === 'critic') text = '```json\n{"banal": 2, "signes": [], "ce_qui_est_propre": "x", "correctif": ""}\n```';
    else if (step === 'critique') text = '## Propositions\nok';
    else if (step === 'fuse') text = '```html\n<!doctype html><p>fusion</p>\n```';
    else {
      const nom = prompt.match(/\\"nom\\": \\"(Lecture \d)/)?.[1] || 'direct';
      text = '```html\n<!doctype html><p>' + nom + (/Trop proche d'une autre proposition/.test(prompt) ? ' v2' : '') + '</p>\n```';
    }
    sse(res, [{ data: { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10000, candidatesTokenCount: 2000, thoughtsTokenCount: 2000 } } }]);
  });
  const saved = Object.fromEntries(OTHER_KEYS.map(k => [k, process.env[k]]));
  for (const k of OTHER_KEYS) delete process.env[k];
  Object.assign(process.env, { GEMINI_BASE_URL: api.url, GEMINI_API_KEY: 'g' });
  return { api, calls, close: async () => { await api.close(); delete process.env.GEMINI_BASE_URL; for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v; } };
}

test('Gemini seul par défaut : Claude et GPT ne sont ni requis ni signalés', () => {
  assert.deepEqual(activeProviders({}), ['gemini']);
  assert.deepEqual(activeProviders({ providers: ['gemini', 'claude'] }), ['gemini', 'claude']);
  assert.equal(DEFAULT_MODELS.gemini, 'gemini-4-neon');
  assert.equal(DEFAULT_MODELS.judge, 'gemini');
  const m = { ...DEFAULT_MODELS };
  assert.equal(modelFor('gemini', 'render', m, {}), 'gemini-4-neon');
  assert.equal(modelFor('gemini', 'render', m, { generation: { pro: 'render' } }), 'gemini-4-carbon');
  assert.equal(modelFor('gemini', 'reading', m, { generation: { pro: 'render' } }), 'gemini-4-neon');
  assert.equal(modelFor('gemini', 'critic', m, { generation: { pro: 'all' } }), 'gemini-4-carbon');
});

test('directions : un seul modèle → 3 directions à température croissante ; plusieurs → une par fournisseur', () => {
  assert.deepEqual(planSlots(['gemini'], {}, 3).map(s => [s.id, s.temperature]), [['gemini-1', 1], ['gemini-2', 1.35], ['gemini-3', 1.7]]);
  assert.equal(planSlots(['gemini'], {}).length, 1); // défaut : Gemini explore UNE direction (Claude Code fait le rendu principal)
  assert.equal(planSlots(['gemini'], { generation: { directions: 2 } }).length, 2);
  assert.deepEqual(planSlots(['claude', 'gemini'], {}).map(s => s.id), ['claude', 'gemini']);
  // Liste courte : jamais une famille déjà prise, tirage au hasard parmi les autres.
  const list = familyShortlist(['editorial', 'Minimal'], { random: () => 0 });
  assert.equal(list.length, 3);
  assert.ok(list.every(f => !['editorial', 'minimal'].includes(f.id)));
});

test('proximité : même palette ou même police de titres = trop proches', () => {
  const a = { palette: { '--color-bg': '#F4EFE6', '--color-accent': '#B5452B' }, typographie: { titres: 'Fraunces, 48px' } };
  assert.match(tooClose(a, { palette: { '--color-bg': '#F2EEE4', '--color-accent': '#B04A30' } }), /même palette/);
  assert.match(tooClose(a, { typographie: { titres: '"Fraunces" 40px 600' } }), /même police de titres/);
  assert.equal(tooClose(a, { palette: { '--color-bg': '#0E0E0E', '--color-accent': '#D7FF3A' }, typographie: { titres: 'Space Grotesk' } }), '');
  assert.deepEqual(parseDivergence('```json\n{"paires":[{"a":"gemini-1","b":"gemini-2","similarite":12,"pourquoi":"x"}]}\n```'), [{ a: 'gemini-1', b: 'gemini-2', similarite: 10, pourquoi: 'x' }]);
});

test('compare avec Gemini seul : 3 directions qui divergent, juge de divergence, coût estimé puis réel', async () => {
  const f = await fakeGemini();
  const dir = tempDesign();
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Accueil mobile 390px', { directions: 3, capture: false, log: m => logs.push(m) });
    // Coût annoncé avant le premier appel, aucune plainte sur des clés Claude/GPT absentes.
    assert.match(logs[0], /^≈ Coût estimé : .*\$ · .* appels · 3 directions · gemini-4-neon/);
    assert.ok(!logs.some(l => /ANTHROPIC|OPENAI|Ignorés/.test(l)), logs.join('\n'));
    assert.deepEqual(meta.order, ['gemini-1', 'gemini-2', 'gemini-3']);
    for (const k of meta.order) assert.equal(meta.status[k], 'done');

    // Lectures séquentielles : température qui monte, liste courte de familles pas encore prises.
    const reads = f.calls.filter(c => c.step === 'reading');
    assert.equal(reads.length, 3);
    assert.deepEqual(reads.map(r => r.config.temperature), [1, 1.35, 1.7]);
    assert.equal(reads[0].config.thinkingConfig.thinkingLevel, 'high');
    assert.doesNotMatch(reads[0].prompt, /Ta famille de design/);
    assert.match(reads[1].prompt, /Ta famille de design[\s\S]*Les directions précédentes ont pris : Minimal/);
    assert.match(reads[1].prompt, /Lectures déjà proposées[\s\S]*Lecture 1[\s\S]*Palette : --color-bg #F4EFE6/);
    const fam1 = meta.readings['gemini-1'].famille, fam2 = meta.readings['gemini-2'].famille, fam3 = meta.readings['gemini-3'].famille;
    assert.equal(new Set([fam1, fam2, fam3]).size, 3, 'trois familles différentes');
    assert.equal(meta.readings['gemini-3']._exploration, true);
    // Les rendus suivent leur lecture, à température par défaut.
    const renders = f.calls.filter(c => c.step === 'render');
    assert.ok(renders.slice(0, 3).every(r => r.config.temperature === undefined));

    // Juge de divergence : 1 et 3 trop proches → la 3 (la plus tardive) est refaite, une fois.
    assert.equal(f.calls.filter(c => c.step === 'divergence').length, 1);
    assert.deepEqual(meta.divergence.reprises, ['gemini-3']);
    assert.equal(readFileSync(join(vdir, 'gemini-3.html'), 'utf8'), '<!doctype html><p>Lecture 3 v2</p>');
    assert.ok(existsSync(join(vdir, '_avant-divergence', 'gemini-3.html')));
    assert.ok(logs.some(l => /Gemini · direction 3 trop proche de Gemini · direction 1 \(8\/10\)/.test(l)), logs.join('\n'));

    // Critique (Gemini juge) et coût réel d'après usageMetadata : 10k en entrée, 4k en sortie par appel.
    assert.equal(meta.status.critique, 'done');
    const n = f.calls.length;
    assert.equal(meta.cost.calls, n);
    assert.equal(meta.cost.in, 10000 * n);
    assert.ok(Math.abs(meta.cost.usd - n * (10000 * 3 + 4000 * 15) / 1e6) < 1e-3);
    assert.ok(logs.some(l => /^≈ Coût réel : /.test(l)));
    assert.equal(meta.labels['gemini-2'], 'Gemini · direction 2');

    // Fusion axe par axe entre directions, par Gemini.
    const r = await fuse(dir, 'latest', { keep: 'structure:gemini-1, palette:gemini-3', capture: false });
    assert.equal(r.file, 'fusion.html');
    assert.match(f.calls.at(-1).prompt, /structure : de la proposition gemini-1/);
  } finally { await f.close(); }
});

test('juge de divergence : des directions déjà distinctes ne sont pas refaites', async () => {
  const f = await fakeGemini({ similar: 4 });
  const dir = tempDesign();
  try {
    const { meta } = await compare(dir, 'Accueil', { directions: 3, capture: false, judge: false, critic: false });
    assert.deepEqual(meta.divergence.reprises, []);
    assert.equal(f.calls.filter(c => c.step === 'render').length, 3);
  } finally { await f.close(); }
});

test('modèle puissant pour les rendus seulement, et plafond de coût', async () => {
  const f = await fakeGemini({ similar: 0 });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ generation: { pro: 'render', directions: 2, maxCostUsd: 0.01 } }));
  try {
    const cheap = estimateCompare(dir, 'Accueil', { pro: 'off' });
    const pro = estimateCompare(dir, 'Accueil');
    assert.ok(pro.max > cheap.max, 'le modèle puissant coûte plus');
    assert.deepEqual(pro.models.sort(), ['gemini-4-carbon', 'gemini-4-neon']);
    assert.equal(pro.slots, 2);
    await assert.rejects(compare(dir, 'Accueil', { capture: false }), e => e.kind === 'cost' && /plafond/.test(e.message));
    assert.equal(f.calls.length, 0, 'rien n\'est dépensé au-dessus du plafond');
    const { meta } = await compare(dir, 'Accueil', { capture: false, judge: false, critic: false, force: true });
    const byStep = s => [...new Set(f.calls.filter(c => c.step === s).map(c => c.model))];
    assert.deepEqual(byStep('reading'), ['gemini-4-neon']);
    assert.deepEqual(byStep('render'), ['gemini-4-carbon']);
    assert.equal(meta.models['gemini-1'], 'gemini-4-carbon');
  } finally { await f.close(); }
});

test('sans clé Gemini : message clair, sans parler de Claude ni de GPT', async () => {
  const saved = Object.fromEntries([...OTHER_KEYS, 'GEMINI_API_KEY'].map(k => [k, process.env[k]]));
  for (const k of Object.keys(saved)) delete process.env[k];
  process.env.ANTHROPIC_API_KEY = 'a'; // une clé Claude seule ne suffit pas : Claude est désactivé
  try {
    await assert.rejects(compare(tempDesign(), 'Accueil', { capture: false }), e => /GEMINI_API_KEY/.test(e.message) && !/ANTHROPIC|OPENAI/.test(e.message));
  } finally { delete process.env.ANTHROPIC_API_KEY; for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v; }
});

test('prix : catalogue daté, surcharge par le projet', () => {
  assert.deepEqual(priceOf('gemini-3.8-flash', { date: new Date('2026-12-09') }), { in: 0.75, out: 3.75, source: 'catalogue' });
  assert.equal(priceOf('gemini-3.8-flash', { date: new Date('2027-01-02') }).in, 1.5);
  assert.equal(priceOf('gemini-x', { pricing: { 'gemini-x': { in: 1, out: 2 } } }).out, 2);
  assert.equal(priceOf('modele-inconnu'), null);
  assert.equal(costOf('gemini-4-neon', { in: 1e6, out: 1e6 }), 18);
});

test('banc d\'essai avec Gemini seul : une paire, côté getdesign = la direction gardée', async () => {
  const f = await fakeGemini({ similar: 0 });
  const dir = tempDesign();
  try {
    const { id, dir: vdir } = await compare(dir, 'Accueil', { directions: 3, capture: false, judge: false, critic: false });
    const mp = join(vdir, 'meta.json');
    const m = JSON.parse(readFileSync(mp, 'utf8'));
    m.feedback = { 'gemini-2.html': { verdict: 'keep' } };
    writeFileSync(mp, JSON.stringify(m));
    const b = await runBench(dir, '', { version: id, capture: false });
    assert.deepEqual(b.meta.pairs, ['gemini']);
    assert.equal(b.meta.sources.gemini, 'gemini-2.html');
    const files = ['a.html', 'b.html'].map(x => readFileSync(join(b.dir, 'gemini', x), 'utf8'));
    assert.ok(files.includes('<!doctype html><p>Lecture 2</p>'));
  } finally { await f.close(); }
});
