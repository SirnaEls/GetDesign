// Comparaison de bout en bout contre de fausses API : trois modèles, un en échec, fusion par un juge de repli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare } from '../lib/compare.js';
import { serve, sse, tempDesign } from './helpers.js';

test('compare : versions écrites, erreur claire pour le modèle cassé, fusion par un autre juge', async () => {
  const api = await serve((req, e, res) => {
    if (req.url.startsWith('/v1/messages')) { // Claude : modèle inconnu
      res.writeHead(404, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'model: claude-nope' } }));
    }
    if (req.url.startsWith('/v1/responses')) {
      const isJudge = JSON.stringify(e.body).includes('Propositions');
      return sse(res, [
        { data: { type: 'response.output_text.delta', delta: isJudge ? '## Analyse\nGPT 7/10\n```html\n<!doctype html><p>fusion</p>\n```' : '```html\n<!doctype html><p>gpt</p>\n```\nChoix : sobre.' } },
        { data: { type: 'response.completed', response: { status: 'completed' } } },
      ]);
    }
    return sse(res, [{ data: { candidates: [{ content: { parts: [{ text: '```html\n<!doctype html><p>gemini</p>\n```' }] }, finishReason: 'STOP' }] } }]);
  });
  Object.assign(process.env, { ANTHROPIC_BASE_URL: api.url, OPENAI_BASE_URL: api.url, GEMINI_BASE_URL: api.url, ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'b', GEMINI_API_KEY: 'c' });
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ models: { claude: 'claude-nope', judge: 'claude' }, generation: { effort: 'medium' } }));
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Écran test', { log: m => logs.push(m) });
    assert.equal(meta.status.claude, 'error');
    assert.equal(meta.errorKinds.claude, 'model_not_found');
    assert.match(meta.errors.claude, /claude-nope/);
    assert.equal(meta.status.gpt, 'done'); assert.equal(meta.status.gemini, 'done');
    assert.equal(readFileSync(join(vdir, 'gemini.html'), 'utf8'), '<!doctype html><p>gemini</p>');
    assert.equal(meta.status.fusion, 'done');
    assert.match(meta.models.fusion, /gpt/);
    assert.equal(readFileSync(join(vdir, 'fusion.html'), 'utf8'), '<!doctype html><p>fusion</p>');
    assert.ok(existsSync(join(vdir, 'judge.md')));
    assert.ok(logs.some(l => /✖ Claude : modèle « claude-nope »/.test(l)), logs.join('\n'));
    const gptReq = api.requests.find(r => r.url === '/v1/responses');
    assert.deepEqual(gptReq.body.reasoning, { effort: 'medium' });
  } finally {
    await api.close();
    for (const k of ['ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL', 'GEMINI_BASE_URL']) delete process.env[k];
  }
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

test('juge à court de crédit : un autre modèle fait la fusion', async () => {
  const api = await serve((req, e, res) => {
    const isJudge = JSON.stringify(e.body).includes('Propositions');
    if (req.url.startsWith('/v1/messages')) {
      if (isJudge) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } })); }
      return sse(res, [
        { event: 'content_block_delta', data: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '```html\n<!doctype html><p>claude</p>\n```' } } },
        { event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
        { event: 'message_stop', data: { type: 'message_stop' } },
      ]);
    }
    if (req.url.startsWith('/v1/responses')) {
      return sse(res, [
        { data: { type: 'response.output_text.delta', delta: isJudge ? '## Analyse\nok\n```html\n<!doctype html><p>fusion gpt</p>\n```' : '```html\n<!doctype html><p>gpt</p>\n```' } },
        { data: { type: 'response.completed', response: { status: 'completed' } } },
      ]);
    }
    res.writeHead(500); res.end();
  });
  Object.assign(process.env, { ANTHROPIC_BASE_URL: api.url, OPENAI_BASE_URL: api.url, ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'b' });
  delete process.env.GEMINI_API_KEY;
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ models: { judge: 'claude' } }));
  const logs = [];
  try {
    const { dir: vdir, meta } = await compare(dir, 'Écran juge', { only: ['claude', 'gpt'], label: 'Juge en panne', log: m => logs.push(m) });
    assert.equal(meta.label, 'Juge en panne');
    assert.match(vdir, /juge-en-panne$/);
    assert.equal(meta.status.claude, 'done');
    assert.equal(meta.status.fusion, 'done');
    assert.match(meta.models.fusion, /gpt/);
    assert.equal(meta.errors?.fusion, undefined);
    assert.equal(readFileSync(join(vdir, 'fusion.html'), 'utf8'), '<!doctype html><p>fusion gpt</p>');
    assert.ok(logs.some(l => /Le juge passe à GPT/.test(l)), logs.join('\n'));
  } finally {
    await api.close();
    for (const k of ['ANTHROPIC_BASE_URL', 'OPENAI_BASE_URL']) delete process.env[k];
  }
});
