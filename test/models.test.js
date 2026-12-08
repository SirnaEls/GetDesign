// Tests des appels modèles contre de fausses API locales (aucun appel réel, aucune clé réelle).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generate, classifyError, checkProvider, sseEvents, ProviderError } from '../lib/models.js';
import { serve, sse } from './helpers.js';

let api; let route = () => {};
before(async () => {
  api = await serve((req, entry, res) => route(req, entry, res));
  process.env.ANTHROPIC_BASE_URL = process.env.OPENAI_BASE_URL = process.env.GEMINI_BASE_URL = api.url;
});
after(() => api.close());
beforeEach(() => {
  api.requests.length = 0;
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test'; process.env.OPENAI_API_KEY = 'sk-test'; process.env.GEMINI_API_KEY = 'g-test';
});
const json = (res, status, data, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(data)); };
const img = [{ mime: 'image/png', data: 'AAAA', label: 'Réf 1' }];

test('Claude : requête Messages en streaming, image en base64, texte assemblé', async () => {
  route = (req, e, res) => sse(res, [
    { event: 'message_start', data: { type: 'message_start', message: { id: 'm' } } },
    { event: 'ping', data: { type: 'ping' } },
    { event: 'content_block_start', data: { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } } },
    { event: 'content_block_start', data: { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } } },
    { event: 'content_block_delta', data: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '```html\n<p>' } } },
    { event: 'content_block_delta', data: { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'ok</p>\n```' } } },
    { event: 'message_delta', data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
    { event: 'message_stop', data: { type: 'message_stop' } },
  ]);
  const text = await generate('claude', { system: 'S', prompt: 'P', images: img, model: 'claude-opus-5-5' });
  assert.equal(text, '```html\n<p>ok</p>\n```');
  const r = api.requests[0];
  assert.equal(r.url, '/v1/messages');
  assert.equal(r.headers['x-api-key'], 'sk-ant-test');
  assert.equal(r.headers['anthropic-version'], '2026-10-21');
  assert.equal(r.headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(r.body.stream, true);
  assert.equal(r.body.fallbacks, 'default');
  assert.equal(r.body.max_tokens, 64000);
  assert.deepEqual(r.body.output_config, { effort: 'high' });
  assert.equal(r.body.thinking, undefined); // Opus 5.5 : réflexion adaptative par défaut, "disabled" est refusé
  assert.equal(r.body.temperature, undefined);
  assert.deepEqual(r.body.messages[0].content[1], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
});

test('Claude : pas de repli serveur pour un modèle qui ne le gère pas', async () => {
  route = (req, e, res) => sse(res, [{ data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } }]);
  await generate('claude', { system: 'S', prompt: 'P', model: 'claude-haiku-5-5' });
  assert.equal(api.requests[0].body.fallbacks, undefined);
  assert.equal(api.requests[0].headers['anthropic-beta'], undefined);
});

test('Claude : max_tokens et refus deviennent des erreurs claires', async () => {
  route = (req, e, res) => sse(res, [{ data: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'x' } } }, { data: { type: 'message_delta', delta: { stop_reason: 'max_tokens' } } }]);
  await assert.rejects(generate('claude', { system: 'S', prompt: 'P' }), e => e.kind === 'truncated' && /maxTokens/.test(e.message));
  route = (req, e, res) => sse(res, [{ data: { type: 'message_delta', delta: { stop_reason: 'refusal' } } }]);
  await assert.rejects(generate('claude', { system: 'S', prompt: 'P' }), e => e.kind === 'refusal');
});

test('Claude : un repli serveur remplace le texte du modèle qui a refusé', async () => {
  route = (req, e, res) => sse(res, [
    { data: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'début abandonné' } } },
    { data: { type: 'content_block_start', content_block: { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } } } },
    { data: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'réponse' } } },
    { data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
  ]);
  assert.equal(await generate('claude', { system: 'S', prompt: 'P' }), 'réponse');
});

test('Claude : erreur dans le flux (surcharge)', async () => {
  route = (req, e, res) => sse(res, [{ event: 'error', data: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } }]);
  await assert.rejects(generate('claude', { system: 'S', prompt: 'P' }), e => e.kind === 'overloaded');
});

test('GPT : Responses API, consignes en message developer, image en data URL', async () => {
  route = (req, e, res) => sse(res, [
    { event: 'response.created', data: { type: 'response.created', response: { status: 'in_progress' } } },
    { event: 'response.output_text.delta', data: { type: 'response.output_text.delta', delta: '<p>' } },
    { event: 'response.output_text.delta', data: { type: 'response.output_text.delta', delta: 'gpt</p>' } },
    { event: 'response.completed', data: { type: 'response.completed', response: { status: 'completed' } } },
  ]);
  assert.equal(await generate('gpt', { system: 'S', prompt: 'P', images: img, model: 'gpt-6.2-astra' }), '<p>gpt</p>');
  const r = api.requests[0];
  assert.equal(r.url, '/v1/responses');
  assert.equal(r.headers.authorization, 'Bearer sk-test');
  assert.equal(r.body.instructions, undefined);
  assert.deepEqual(r.body.input[0], { role: 'developer', content: 'S' });
  assert.deepEqual(r.body.input[1].content[1], { type: 'input_image', image_url: 'data:image/png;base64,AAAA', detail: 'auto' });
  assert.deepEqual(r.body.reasoning, { effort: 'high' });
  assert.equal(r.body.max_output_tokens, 64000);
  assert.equal(r.body.temperature, undefined);
});

test('GPT : réponse incomplète (limite de tokens)', async () => {
  route = (req, e, res) => sse(res, [{ data: { type: 'response.incomplete', response: { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } } } }]);
  await assert.rejects(generate('gpt', { system: 'S', prompt: 'P' }), e => e.kind === 'truncated');
});

test('Gemini : streamGenerateContent, pensées ignorées, image inlineData', async () => {
  route = (req, e, res) => sse(res, [
    { data: { candidates: [{ content: { parts: [{ text: 'je réfléchis', thought: true }] } }] } },
    { data: { candidates: [{ content: { parts: [{ text: '<p>gem' }] } }] } },
    { data: { candidates: [{ content: { parts: [{ text: 'ini</p>' }] }, finishReason: 'STOP' }] } },
  ]);
  assert.equal(await generate('gemini', { system: 'S', prompt: 'P', images: img, model: 'gemini-4-neon' }), '<p>gemini</p>');
  const r = api.requests[0];
  assert.equal(r.url, '/v1beta/models/gemini-4-neon:streamGenerateContent?alt=sse');
  assert.equal(r.headers['x-goog-api-key'], 'g-test');
  assert.deepEqual(r.body.systemInstruction, { parts: [{ text: 'S' }] });
  assert.deepEqual(r.body.contents[0].parts[1], { inlineData: { mimeType: 'image/png', data: 'AAAA' } });
  assert.equal(r.body.generationConfig.maxOutputTokens, 65536);
});

test('Gemini : MAX_TOKENS et blocage', async () => {
  route = (req, e, res) => sse(res, [{ data: { candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }] } }]);
  await assert.rejects(generate('gemini', { system: 'S', prompt: 'P' }), e => e.kind === 'truncated');
  route = (req, e, res) => sse(res, [{ data: { promptFeedback: { blockReason: 'SAFETY' } } }]);
  await assert.rejects(generate('gemini', { system: 'S', prompt: 'P' }), e => e.kind === 'refusal');
});

test('clé absente : message qui dit où la mettre, sans appel réseau', async () => {
  delete process.env.OPENAI_API_KEY;
  await assert.rejects(generate('gpt', { system: 'S', prompt: 'P' }), e => e.kind === 'missing_key' && /OPENAI_API_KEY/.test(e.message) && /\.env/.test(e.message));
  assert.equal(api.requests.length, 0);
});

test('modèle inconnu, clé refusée et quota : erreurs HTTP classées pour les trois API', async () => {
  const cases = [
    ['claude', 404, { type: 'error', error: { type: 'not_found_error', message: 'model: claude-x' } }, 'model_not_found'],
    ['claude', 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 'auth'],
    ['claude', 400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }, 'quota'],
    ['gpt', 404, { error: { message: 'The model `gpt-x` does not exist', type: 'invalid_request_error', code: 'model_not_found' } }, 'model_not_found'],
    ['gpt', 401, { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }, 'auth'],
    ['gpt', 429, { error: { message: 'You exceeded your current quota', type: 'insufficient_quota', code: 'insufficient_quota' } }, 'quota'],
    ['gemini', 404, { error: { code: 404, message: 'models/gemini-x is not found', status: 'NOT_FOUND' } }, 'model_not_found'],
    ['gemini', 400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }, 'auth'],
    ['gemini', 429, { error: { code: 429, message: 'You exceeded your current quota', status: 'RESOURCE_EXHAUSTED' } }, 'quota'],
  ];
  for (const [p, status, body, kind] of cases) {
    route = (req, e, res) => json(res, status, body);
    await assert.rejects(generate(p, { system: 'S', prompt: 'P', model: 'm-test' }), e => {
      assert.ok(e instanceof ProviderError);
      assert.equal(e.kind, kind, `${p} ${status}`);
      if (kind === 'model_not_found') assert.match(e.message, /m-test.*design\.config\.json/);
      return true;
    });
  }
});

test('surcharge puis succès : nouvel essai automatique avec Retry-After', async () => {
  let n = 0; const retries = [];
  route = (req, e, res) => (n++ === 0
    ? json(res, 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, { 'retry-after': '0' })
    : sse(res, [{ data: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } } }, { data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } }]));
  const text = await generate('claude', { system: 'S', prompt: 'P', onRetry: err => retries.push(err.kind) });
  assert.equal(text, 'ok');
  assert.deepEqual(retries, ['overloaded']);
});

test('délai dépassé : erreur timeout', async () => {
  route = (req, e, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write(': ping\n\n'); }; // ne finit jamais
  await assert.rejects(generate('claude', { system: 'S', prompt: 'P', timeoutMs: 300 }), e => e.kind === 'timeout');
});

test('flux coupé sans fin de message : erreur réseau', async () => {
  route = (req, e, res) => sse(res, [{ data: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'x' } } }]);
  await assert.rejects(generate('claude', { system: 'S', prompt: 'P' }), e => e.kind === 'network');
});

test('doctor : vérifie le modèle via les endpoints models, sans générer', async () => {
  route = (req, e, res) => (/gpt-bad/.test(req.url) ? json(res, 404, { error: { code: 'model_not_found', message: 'nope' } }) : json(res, 200, { id: 'x' }));
  const ok = await checkProvider('claude', 'claude-opus-5-5');
  assert.equal(ok.ok, true);
  assert.equal(api.requests[0].url, '/v1/models/claude-opus-5-5');
  assert.equal(api.requests[0].method, 'GET');
  const bad = await checkProvider('gpt', 'gpt-bad');
  assert.equal(bad.ok, false); assert.equal(bad.kind, 'model_not_found');
  await checkProvider('gemini', 'gemini-4-neon');
  assert.equal(api.requests.at(-1).url, '/v1beta/models/gemini-4-neon');
  delete process.env.GEMINI_API_KEY;
  assert.equal((await checkProvider('gemini', 'gemini-4-neon')).kind, 'missing_key');
});

test('doctor --live : une clé valide sur un compte sans crédit est détectée', async () => {
  process.env.GEMINI_API_KEY = 'k';
  route = (req, e, res) => req.method === 'GET'
    ? json(res, 200, { name: 'models/gemini-4-neon' })
    : json(res, 429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } });
  assert.equal((await checkProvider('gemini', 'gemini-4-neon')).ok, true);
  const live = await checkProvider('gemini', 'gemini-4-neon', { live: true });
  assert.equal(live.ok, false); assert.equal(live.kind, 'quota');
  route = (req, e, res) => req.method === 'GET' ? json(res, 200, {}) : sse(res, [{ data: { candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }] } }]);
  assert.equal((await checkProvider('gemini', 'gemini-4-neon', { live: true })).ok, true);
});

test('parseur SSE : évènements multi-lignes, commentaires, CRLF, morceaux coupés', async () => {
  async function* chunks() { yield 'event: a\r\ndata: {"x"'; yield ':1}\r\n\r\n: commentaire\n'; yield 'data: l1\ndata: l2\n\n'; }
  const out = []; for await (const e of sseEvents(chunks())) out.push(e);
  assert.deepEqual(out, [{ event: 'a', data: '{"x":1}' }, { event: 'message', data: 'l1\nl2' }]);
});

test('classifyError : Gemini 429 avec retryDelay court = limite de débit (réessayable)', () => {
  const e = classifyError('gemini', 429, JSON.stringify({ error: { status: 'RESOURCE_EXHAUSTED', message: 'rate', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12s' }] } }));
  assert.equal(e.kind, 'rate_limit'); assert.equal(e.retryable, true); assert.equal(e.retryAfter, 12);
});
