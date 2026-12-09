// Comparaison avec familles, goût et piste d'exploration ; critique visuelle avec reprise ; banc d'essai à l'aveugle ; Studio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare } from '../lib/compare.js';
import { runBench, listBenches, vote, benchScore, coldPrompt } from '../lib/bench.js';
import { recordVerdict } from '../lib/taste.js';
import { startServer } from '../lib/server.js';
import { tempDesign } from './helpers.js';
import { fakeApis } from './fake-apis.js';

test('compare : chaque lecture choisit sa famille, le goût va aux lectures « dans le goût », la dernière explore', async () => {
  const f = await fakeApis({ families: { claude: 'editorial', gpt: 'brutaliste', gemini: 'dense-technique' } });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ generation: { order: ['claude', 'gpt', 'gemini'] } }));
  recordVerdict(dir, { version: 'v0', file: 'claude.html', verdict: 'keep', reason: 'la serif immense', family: 'editorial' });
  recordVerdict(dir, { version: 'v0', file: 'gpt.html', verdict: 'reject', reason: 'cartes partout', family: 'minimal' });
  try {
    const { meta } = await compare(dir, 'Accueil', { capture: false, judge: false, critic: false });
    const reads = f.calls.filter(c => c.step === 'reading');
    // Catalogue de familles pour tous : des options, pas une consigne.
    assert.ok(reads.every(r => /Familles de design \(options, pas une consigne\)[\s\S]*`brutaliste`/.test(r.prompt)));
    // Claude et GPT voient le goût ; Gemini (dernier) est la piste d'exploration et ne le voit pas.
    assert.match(reads[0].prompt, /Goût appris sur ce projet[\s\S]*la serif immense/);
    const gem = reads.find(r => r.provider === 'gemini');
    assert.doesNotMatch(gem.prompt, /la serif immense/);
    assert.match(gem.prompt, /piste d'exploration[\s\S]*autre que : Éditorial/);
    assert.equal(meta.explore, 'gemini');
    assert.equal(meta.readings.gemini._exploration, true);
    assert.equal(meta.readings.claude.famille, 'editorial');
    // Le rendu reçoit les garde-fous de SA famille, après coup.
    const renders = f.calls.filter(c => c.step === 'render');
    assert.match(renders.find(c => c.provider === 'claude').prompt, /Famille choisie : Éditorial/);
    assert.match(renders.find(c => c.provider === 'gpt').prompt, /Famille choisie : Brutaliste/);
  } finally { await f.close(); }
});

test('compare : deux lectures dans la même famille sont trop proches', async () => {
  const f = await fakeApis({ families: { claude: 'editorial', gpt: 'minimal', gemini: 'ludique', clash: true } });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ generation: { order: ['claude', 'gpt', 'gemini'] } }));
  const logs = [];
  try {
    const { meta } = await compare(dir, 'Accueil', { capture: false, judge: false, critic: false, log: m => logs.push(m) });
    assert.ok(logs.some(l => /GPT : trop proche de Claude \(même famille de design/.test(l)), logs.join('\n'));
    assert.equal(meta.readings.gpt.famille, 'minimal');
  } finally { await f.close(); }
});

test('critique visuelle : une proposition banale est reprise avant présentation, en gardant sa lecture', async () => {
  const f = await fakeApis({ banal: { gemini: 8 } });
  const dir = tempDesign();
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Accueil', { capture: false, judge: false, log: m => logs.push(m) });
    const critics = f.calls.filter(c => c.step === 'critic');
    assert.equal(critics.length, 4, '3 critiques + 1 après reprise');
    // Chaque critique ne voit qu'une proposition et sa propre lecture : pas de comparaison qui lisse.
    for (const c of critics) assert.equal(['<p>claude', '<p>gpt', '<p>gemini'].filter(x => c.prompt.includes(x)).length, 1);
    assert.match(critics[0].sys, /n'est PAS un défaut/);
    assert.equal(readFileSync(join(vdir, 'gemini.html'), 'utf8'), '<!doctype html><p>gemini v2</p>');
    assert.equal(readFileSync(join(vdir, '_avant-critique', 'gemini.html'), 'utf8'), '<!doctype html><p>gemini</p>');
    const retry = f.calls.filter(c => c.step === 'render' && c.provider === 'gemini').at(-1);
    assert.match(retry.prompt, /Ta lecture \(ton contrat\)[\s\S]*Retour du critique[\s\S]*pas plus sage/);
    assert.deepEqual([meta.critic.gemini.banal, meta.critic.gemini.avant], [2, 8]);
    assert.equal(meta.critic.claude.banal, 1);
    assert.ok(!existsSync(join(vdir, '_avant-critique', 'claude.html')));
    assert.ok(logs.some(l => /Gemini jugée banale \(8\/10\)/.test(l)), logs.join('\n'));
  } finally { await f.close(); }
});

test('critique visuelle en mode "flag" : signale sans reprendre', async () => {
  const f = await fakeApis({ banal: { gpt: 9 } });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ generation: { critic: 'flag' } }));
  try {
    const { meta } = await compare(dir, 'Accueil', { capture: false, judge: false });
    assert.equal(meta.critic.gpt.banal, 9);
    assert.equal(f.calls.filter(c => c.step === 'render').length, 3);
  } finally { await f.close(); }
});

test('banc d\'essai : getdesign contre prompt à froid, origine masquée jusqu\'au vote, score cumulé', async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'brief.md'), '# Brief\n<!-- consigne -->\nApp de récitation du Coran pour pratiquants.');
  try {
    const { id: vid } = await compare(dir, 'Accueil mobile', { capture: false, judge: false, critic: false });
    f.calls.length = 0;
    let n = 0;
    const r = await runBench(dir, '', { version: vid, capture: false, random: () => [0.2, 0.8, 0.2][n++ % 3] });
    // Le prompt à froid : la demande et le brief, rien d'autre.
    const cold = f.calls.filter(c => c.step === 'render');
    assert.equal(cold.length, 3);
    for (const c of cold) {
      assert.match(c.prompt, /App de récitation du Coran[\s\S]*Accueil mobile/);
      assert.doesNotMatch(c.prompt, /Références retenues|Familles de design|Tokens|consigne/);
      assert.doesNotMatch(c.sys, /lecture|anti-slop/);
    }
    assert.equal(coldPrompt(dir, 'X', { bare: true }), 'X');
    const list = listBenches(dir);
    assert.equal(list[0].pairs.length, 3);
    assert.ok(list[0].pairs.every(p => !p.reveal), 'origine masquée avant le vote');
    const sides = ['a', 'b'].map(s => readFileSync(join(r.dir, 'claude', `${s}.html`), 'utf8'));
    assert.ok(sides.includes('<!doctype html><p>claude</p>'));
    const key = JSON.parse(readFileSync(join(r.dir, 'key.json'), 'utf8')).pairs;
    const gdSide = p => (key[p].a === 'getdesign' ? 'a' : 'b');
    const v1 = vote(dir, 'latest', 'claude', gdSide('claude'), 'plus singulier');
    assert.equal(v1.winner, 'getdesign');
    vote(dir, r.id, 'gpt', gdSide('gpt') === 'a' ? 'b' : 'a');
    vote(dir, r.id, 'gemini', '=');
    assert.throws(() => vote(dir, r.id, 'gemini', 'c'), /a, b ou =/);
    const s = benchScore(dir);
    assert.deepEqual([s.getdesign, s.froid, s.egal, s.total, s.tauxGetdesign], [1, 1, 1, 3, 33]);
    assert.deepEqual(s.parModele.claude, { getdesign: 1, froid: 0, egal: 0 });
    assert.ok(listBenches(dir)[0].pairs.every(p => p.reveal), 'révélé après le vote');
    assert.ok(existsSync(join(dir, 'bench', 'score.json')));
  } finally { await f.close(); }
});

test('Studio : Garder / Rejeter avec une raison nourrit le goût du projet ; goût, bibliothèque et banc exposés', async () => {
  const dir = tempDesign();
  const vdir = join(dir, 'versions', 'v1');
  (await import('node:fs')).mkdirSync(vdir, { recursive: true });
  writeFileSync(join(vdir, 'claude.html'), '<p>x</p>');
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify({ task: 'Accueil', readings: { claude: { nom: 'Revue', famille: 'editorial', signature: 'lettrines' } } }));
  const port = 46000 + Math.floor(Math.random() * 2000);
  const server = await startServer(dir, { port, open: false });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  try {
    await post('/api/versions/v1/feedback', { file: 'claude.html', verdict: 'keep', comment: '' });
    await post('/api/versions/v1/feedback', { file: 'claude.html', verdict: 'keep', reason: 'les lettrines donnent du rythme' });
    const j = JSON.parse(readFileSync(join(dir, 'taste', 'journal.json'), 'utf8'));
    assert.equal(j.events.length, 1);
    assert.deepEqual([j.events[0].family, j.events[0].reason], ['editorial', 'les lettrines donnent du rythme']);
    const d = await fetch(base + '/api/design').then(r => r.json());
    assert.match(d.taste.md, /Éditorial · 1 gardée/);
    assert.ok(d.library.families.length >= 8);
    assert.ok(!('path' in d.library.families[0]));
    assert.deepEqual(d.bench.list, []);
    const lib = await post('/api/library/save', { version: 'v1', file: 'claude.html' });
    assert.equal(lib.family, 'editorial');
    assert.match(lib.note, /lettrines donnent du rythme/);
  } finally { await new Promise(ok => server.close(ok)); }
});
