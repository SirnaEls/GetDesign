// Comparaison de bout en bout contre de fausses API : trois modèles, un en échec, fusion par un juge de repli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { compare, captureVersions, createVersionDir } from '../lib/compare.js';
import { findBrowser } from '../lib/importer.js';
import { decodePng } from '../lib/png.js';
import { serve, sse, tempDesign, samplePng } from './helpers.js';

// Système et prompt d'une requête, quel que soit le fournisseur.
const sysOf = b => b.system || b.input?.[0]?.content || b.systemInstruction?.parts?.[0]?.text || '';
const promptOf = b => JSON.stringify(b.messages || b.input?.slice(1) || b.contents);
const reading = (nom, archetype, refs) => '```json\n' + JSON.stringify({ nom, these: 't', ancrages: refs.map(r => ({ reference: r, ce_que_j_en_prends: 'x' })), structure: { archetype, de_haut_en_bas: ['a'] }, signature: nom }) + '\n```';

/** Fausses API : Claude et GPT lisent d'abord la même chose (GPT doit se corriger), Gemini diverge. */
async function fakeApis({ claudeBroken = false } = {}) {
  const calls = [];
  const reply = (provider, e) => {
    const sys = sysOf(e.body), prompt = promptOf(e.body);
    const step = /Étape 1 sur 2/.test(sys) ? 'reading' : /CHOISIR/.test(sys) ? 'critique' : /combinaison qu'il a choisie/.test(sys) ? 'fuse' : 'render';
    calls.push({ provider, step, prompt, sys });
    if (step === 'reading') {
      if (provider === 'gpt' && !/trop proche/.test(prompt)) return reading('Liste éditoriale', 'liste éditoriale', ['Overcast']);
      return { claude: reading('Liste éditoriale', 'liste éditoriale', ['Overcast']), gpt: reading('Plein écran', 'portrait plein écran', ['Apple Music']), gemini: reading('Index', 'index alphabétique dense', ['Linear']) }[provider];
    }
    if (step === 'critique') return '## Propositions\nGPT 7/10\n```html\n<p>ne doit pas rester</p>\n```';
    if (step === 'fuse') return '```html\n<!doctype html><p>fusion choisie</p>\n```';
    return '```html\n<!doctype html><p>' + provider + '</p>\n```\nAjusté : rien.';
  };
  const api = await serve((req, e, res) => {
    if (req.url.startsWith('/v1/messages')) {
      if (claudeBroken) {
        res.writeHead(404, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model: claude-nope' } }));
      }
      return sse(res, [
        { data: { type: 'content_block_delta', delta: { type: 'text_delta', text: reply('claude', e) } } },
        { data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
      ]);
    }
    if (req.url.startsWith('/v1/responses')) return sse(res, [
      { data: { type: 'response.output_text.delta', delta: reply('gpt', e) } },
      { data: { type: 'response.completed', response: { status: 'completed' } } },
    ]);
    return sse(res, [{ data: { candidates: [{ content: { parts: [{ text: reply('gemini', e) }] }, finishReason: 'STOP' }] } }]);
  });
  Object.assign(process.env, { ANTHROPIC_BASE_URL: api.url, OPENAI_BASE_URL: api.url, GEMINI_BASE_URL: api.url, ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'b', GEMINI_API_KEY: 'c' });
  return { api, calls, close: async () => { await api.close(); for (const k of ['ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL', 'GEMINI_BASE_URL']) delete process.env[k]; } };
}

test('compare : lectures séquentielles qui divergent, rendus, critique sans fusion', async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ generation: { effort: 'medium', order: ['claude', 'gpt', 'gemini'] } }));
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Accueil mobile 390px', { capture: false, log: m => logs.push(m) });
    assert.deepEqual(meta.order, ['claude', 'gpt', 'gemini']);
    // Claude lit seul ; GPT voit la lecture de Claude, la recopie, est relancé et diverge ; Gemini voit les deux.
    const reads = f.calls.filter(c => c.step === 'reading');
    assert.equal(reads.length, 4);
    assert.doesNotMatch(reads[0].prompt, /Lectures déjà proposées/);
    assert.match(reads[1].prompt, /Lectures déjà proposées[\s\S]*Liste éditoriale/);
    assert.match(reads[2].prompt, /trop proche de celle de Claude/);
    assert.match(reads[3].prompt, /Liste éditoriale[\s\S]*Plein écran/);
    assert.ok(logs.some(l => /GPT : trop proche de Claude \(même archétype/.test(l)), logs.join('\n'));
    assert.equal(meta.readings.gpt.structure.archetype, 'portrait plein écran');
    // Chaque rendu reçoit SA lecture comme contrat.
    const renders = f.calls.filter(c => c.step === 'render');
    assert.equal(renders.length, 3);
    assert.match(renders.find(c => c.provider === 'gemini').prompt, /Ta lecture \(ton contrat\)[\s\S]*index alphabétique dense/);
    assert.equal(readFileSync(join(vdir, 'gemini.html'), 'utf8'), '<!doctype html><p>gemini</p>');
    assert.ok(existsSync(join(vdir, 'readings.md')));
    // Le juge critique, ne fusionne pas.
    assert.equal(meta.status.critique, 'done');
    assert.ok(!existsSync(join(vdir, 'fusion.html')));
    assert.doesNotMatch(readFileSync(join(vdir, 'judge.md'), 'utf8'), /ne doit pas rester/);
    // Aucun nom de marque « à imiter » dans les consignes.
    assert.ok(f.calls.every(c => !/Linear, Vercel, Stripe/.test(c.sys)));
    const gptReq = f.api.requests.find(r => r.url === '/v1/responses');
    assert.deepEqual(gptReq.body.reasoning, { effort: 'medium' });
  } finally { await f.close(); }
});

test('compare : un modèle cassé est ignoré, la critique passe à un autre juge', async () => {
  const f = await fakeApis({ claudeBroken: true });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ models: { claude: 'claude-nope', judge: 'claude' } }));
  const logs = [];
  try {
    const { meta } = await compare(dir, 'Écran test', { capture: false, log: m => logs.push(m) });
    assert.equal(meta.status.claude, 'error');
    assert.equal(meta.errorKinds.claude, 'model_not_found');
    assert.match(meta.errors.claude, /^lecture : .*claude-nope/);
    assert.equal(meta.status.gpt, 'done'); assert.equal(meta.status.gemini, 'done');
    assert.equal(meta.status.critique, 'done');
    assert.doesNotMatch(meta.models.critique, /claude/);
    assert.ok(logs.some(l => /✖ Claude : modèle « claude-nope »/.test(l)), logs.join('\n'));
  } finally { await f.close(); }
});

test('fuse : combine seulement ce que l\'utilisateur a choisi, jamais une proposition rejetée', async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  try {
    const { id, dir: vdir } = await compare(dir, 'Écran test', { capture: false, judge: false });
    const metaPath = join(vdir, 'meta.json');
    const m = JSON.parse(readFileSync(metaPath, 'utf8'));
    m.feedback = { 'gpt.html': { verdict: 'reject', comment: 'trop chargé' }, 'claude.html': { verdict: 'keep', comment: 'la liste est juste' } };
    writeFileSync(metaPath, JSON.stringify(m));
    const { fuse } = await import('../lib/compare.js');
    const r = await fuse(dir, 'latest', { keep: 'structure:gemini, palette:claude', capture: false });
    assert.equal(r.id, id); assert.equal(r.file, 'fusion.html');
    assert.equal(readFileSync(join(vdir, 'fusion.html'), 'utf8'), '<!doctype html><p>fusion choisie</p>');
    const call = f.calls.find(c => c.step === 'fuse');
    assert.match(call.prompt, /structure : de la proposition gemini/);
    assert.match(call.prompt, /Rejetées \(n'en prends rien\) : gpt/);
    assert.match(call.prompt, /la liste est juste/);
    assert.doesNotMatch(call.prompt, /## Proposition gpt/);
    // Sans --keep : les propositions gardées dans le Studio ; une deuxième fusion ne remplace pas la première.
    const r2 = await fuse(dir, id.slice(0, 20), { capture: false });
    assert.equal(r2.file, 'fusion-2.html');
    assert.match(f.calls.filter(c => c.step === 'fuse')[1].prompt, /Propositions gardées : claude/);
    await assert.rejects(fuse(dir, 'latest', { keep: 'structure:mistral' }), /Pas de proposition « mistral »/);
  } finally { await f.close(); }
});

test('lectures : JSON extrait, proximité détectée sur la structure ou les ancrages', async () => {
  const { parseReading, tooClose, viewportFor, parsePicks } = await import('../lib/compare.js');
  assert.equal(parseReading('blabla ```json\n{"nom":"a"}\n``` fin').nom, 'a');
  assert.equal(parseReading('pas de json'), null);
  const a = { structure: { archetype: 'grille de portraits' }, ancrages: [{ reference: 'Overcast' }, { reference: 'Libby' }] };
  assert.match(tooClose(a, { structure: { archetype: 'Grille de portraits ronds' } }), /archétype/);
  assert.match(tooClose(a, { structure: { archetype: 'liste' }, ancrages: [{ reference: 'overcast' }, { reference: 'Libby ' }] }), /ancrage/);
  assert.equal(tooClose(a, { structure: { archetype: 'plein écran lecteur' }, ancrages: [{ reference: 'Endel' }] }), '');
  assert.deepEqual(viewportFor('Accueil, mobile 390px'), { width: 390, height: 844 });
  assert.deepEqual(viewportFor('Écran PWA'), { width: 390, height: 844 });
  assert.deepEqual(viewportFor('Dashboard'), { width: 1440, height: 900 });
  assert.deepEqual(parsePicks('structure:gemini, palette = claude.html'), [{ axis: 'structure', from: 'gemini' }, { axis: 'palette', from: 'claude' }]);
  assert.throws(() => parsePicks('gemini'), /Format : axe:modèle/);
});

test('dossiers de version uniques : même minute et même début de demande ne se marchent plus dessus', async () => {
  const { createVersionDir } = await import('../lib/compare.js');
  const dir = tempDesign();
  const a = createVersionDir(dir, 'Écran d\'accueil (grille de récitateurs) direction A');
  const b = createVersionDir(dir, 'Écran d\'accueil (grille de récitateurs) direction B');
  const c = createVersionDir(dir, 'Direction B noir neutre');
  assert.notEqual(a.id, b.id);
  assert.match(b.id, /-2$/);
  assert.match(c.id, /direction-b-noir-neutre$/);
  assert.ok(existsSync(a.vdir) && existsSync(b.vdir) && existsSync(c.vdir));
});

test('captures : chaque proposition est rendue au format de la demande, avec tokens et images servis', { skip: !findBrowser() && 'pas de navigateur' }, async () => {
  const dir = tempDesign();
  mkdirSync(join(dir, 'build'), { recursive: true });
  writeFileSync(join(dir, 'build', 'tokens.css'), ':root{--color-bg:#ff5c00}');
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'assets', 'photo.png'), samplePng());
  const { id, vdir } = createVersionDir(dir, 'capture');
  writeFileSync(join(vdir, 'claude.html'), '<!doctype html><link rel="stylesheet" href="/tokens.css"><style>body{margin:0;background:var(--color-bg)}img{width:100%;display:block}</style><img src="/design/assets/photo.png">');
  const done = await captureVersions(dir, id, ['claude.html'], { width: 390, height: 844 });
  assert.deepEqual(done, ['claude.html']);
  const png = decodePng(readFileSync(join(vdir, 'claude.png')));
  assert.equal(png.width, 390);
  // Bas de page : fond orange venu de /tokens.css (l'image fait 390 px de haut).
  const at = (x, y) => [...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 3)];
  assert.deepEqual(at(10, 800), [255, 92, 0]);
  // Haut : l'image de /design/assets (crème).
  assert.deepEqual(at(10, 10), [244, 240, 232]);
});

test('juge à court de crédit : un autre modèle fait la critique', async () => {
  const api = await serve((req, e, res) => {
    const sys = sysOf(e.body);
    const isJudge = /CHOISIR/.test(sys), isRead = /Étape 1 sur 2/.test(sys);
    const out = provider => isRead ? reading(provider, provider === 'claude' ? 'liste' : 'grille', [provider]) : isJudge ? '## Propositions\nok' : '```html\n<!doctype html><p>' + provider + '</p>\n```';
    if (req.url.startsWith('/v1/messages')) {
      if (isJudge) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } })); }
      return sse(res, [
        { data: { type: 'content_block_delta', delta: { type: 'text_delta', text: out('claude') } } },
        { data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
      ]);
    }
    return sse(res, [
      { data: { type: 'response.output_text.delta', delta: out('gpt') } },
      { data: { type: 'response.completed', response: { status: 'completed' } } },
    ]);
  });
  Object.assign(process.env, { ANTHROPIC_BASE_URL: api.url, OPENAI_BASE_URL: api.url, ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'b' });
  delete process.env.GEMINI_API_KEY;
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ models: { judge: 'claude' } }));
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Écran juge', { only: ['claude', 'gpt'], label: 'Juge en panne', capture: false, log: m => logs.push(m) });
    assert.match(vdir, /juge-en-panne$/);
    assert.equal(meta.status.claude, 'done');
    assert.equal(meta.status.critique, 'done');
    assert.match(meta.models.critique, /gpt/);
    assert.equal(meta.errors?.critique, undefined);
    assert.ok(logs.some(l => /Le juge passe à GPT/.test(l)), logs.join('\n'));
  } finally {
    await api.close();
    for (const k of ['ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL']) delete process.env[k];
  }
});
