// Appels directs aux API Claude, GPT et Gemini, sans dépendance (node:https).
// - Réponses en streaming (SSE) : pas de coupure sur les longues générations, et un
//   délai d'inactivité qu'on contrôle nous-mêmes (fetch coupe à 5 min sans en-têtes).
// - Erreurs classées (clé absente, clé refusée, modèle inconnu, quota, surcharge…) avec
//   un message en français qui dit quoi faire.
// Modèles, effort et limites sont surchargeables dans design/design.config.json.
import http from 'node:http';
import https from 'node:https';
import { getEnv } from './env.js';

// getdesign tourne avec Gemini seul par défaut (Claude et GPT restent possibles, mais seulement si
// design.config.json les active dans "providers"). Deux modèles Gemini : Gemini 4 Neon pour tout (les
// modèles Flash donnent des rendus trop moyens, retour de l'utilisateur), et un plus puissant en option (generation.pro : "render" = rendus seulement, "all" = partout).
export const DEFAULT_MODELS = {
  claude: 'claude-opus-5-5',
  gpt: 'gpt-6.2-astra',
  gemini: 'gemini-4-neon',
  geminiPro: 'gemini-4-carbon',
  judge: 'gemini', // fournisseur qui critique et fusionne : claude | gpt | gemini
};
export const DEFAULT_ACTIVE = ['gemini'];

/**
 * Modèles Gemini proposés dans le Studio, avec leur prix en dollars par million de tokens
 * (entrée / sortie, réflexion comprise, contexte ≤ 200k). Relevé en décembre 2026 : surchargeable
 * dans design.config.json → "pricing": { "<modèle>": { "in": 0.75, "out": 3.75 } }.
 * `changes` : hausses annoncées, appliquées automatiquement à partir de leur date.
 */
export const GEMINI_CATALOGUE = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'très économique', in: 0.30, out: 2.50 },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'économique', in: 0.75, out: 3.75, changes: [{ from: '2027-01-01', in: 1.50, out: 7.50 }] },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'intermédiaire', in: 1.50, out: 7.50 },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', tier: 'puissant (défaut)', in: 3.00, out: 15.00 },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', tier: 'le plus puissant', in: 4.00, out: 20.00 },
];
// Prix indicatifs des autres fournisseurs (seulement si on les réactive).
const OTHER_PRICES = { 'claude-opus-5-5': { in: 5, out: 25 }, 'gpt-6.2-astra': { in: 5, out: 30 } };

/** Prix ($/M tokens) d'un modèle à une date : config.pricing, sinon catalogue, sinon null. */
export function priceOf(model, { pricing = {}, date = new Date() } = {}) {
  if (pricing?.[model]) return { in: Number(pricing[model].in) || 0, out: Number(pricing[model].out) || 0, source: 'config' };
  const c = GEMINI_CATALOGUE.find(m => m.id === model);
  if (c) {
    const day = date.toISOString().slice(0, 10);
    const ch = (c.changes || []).filter(x => x.from <= day).at(-1);
    return { in: ch?.in ?? c.in, out: ch?.out ?? c.out, source: 'catalogue' };
  }
  return OTHER_PRICES[model] ? { ...OTHER_PRICES[model], source: 'catalogue' } : null;
}

/** Coût en dollars d'un usage {in, out} (out = sortie + réflexion). null si le prix est inconnu. */
export function costOf(model, usage, opts) {
  const p = priceOf(model, opts);
  return p ? (usage.in * p.in + usage.out * p.out) / 1e6 : null;
}

export const PROVIDERS = {
  claude: {
    label: 'Claude', env: 'ANTHROPIC_API_KEY', baseEnv: 'ANTHROPIC_BASE_URL', base: 'https://api.anthropic.com',
    keysUrl: 'https://console.anthropic.com/settings/keys', billingUrl: 'https://console.anthropic.com/settings/billing',
    examples: 'claude-opus-5-5, claude-sonnet-5-5, claude-fable-5-2',
  },
  gpt: {
    label: 'GPT', env: 'OPENAI_API_KEY', baseEnv: 'OPENAI_BASE_URL', base: 'https://api.openai.com',
    keysUrl: 'https://platform.openai.com/api-keys', billingUrl: 'https://platform.openai.com/settings/organization/billing',
    examples: 'gpt-6.2-astra, gpt-6.2-sol',
  },
  gemini: {
    label: 'Gemini', env: 'GEMINI_API_KEY', baseEnv: 'GEMINI_BASE_URL', base: 'https://generativelanguage.googleapis.com',
    keysUrl: 'https://aistudio.google.com/apikey', billingUrl: 'https://aistudio.google.com/usage',
    examples: 'gemini-4-neon, gemini-4-carbon, gemini-4-hydrogen',
  },
};

// Limites de sortie par défaut (réflexion comprise pour GPT et Gemini).
export const DEFAULT_MAX_TOKENS = { claude: 64000, gpt: 64000, gemini: 65536 };
// Modèles Claude qui acceptent le repli automatique côté serveur en cas de refus.
const CLAUDE_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2']);
const ANTHROPIC_VERSION = '2026-10-21';

export function availableProviders() {
  return Object.entries(PROVIDERS).filter(([, p]) => getEnv(p.env)).map(([k]) => k);
}

/** Fournisseurs que le projet utilise (config.providers, Gemini seul par défaut). Les autres sont ignorés en silence. */
export function activeProviders(config = {}) {
  const list = Array.isArray(config.providers) && config.providers.length ? config.providers : DEFAULT_ACTIVE;
  return list.filter(p => PROVIDERS[p]);
}

/** Modèle d'un fournisseur pour une étape (lecture, rendu, critique…) : le puissant si generation.pro le demande. */
export function modelFor(provider, step, models, config = {}) {
  const pro = config.generation?.pro || 'off';
  if (provider === 'gemini' && models.geminiPro && (pro === 'all' || (pro === 'render' && ['render', 'fuse'].includes(step)))) return models.geminiPro;
  return models[provider];
}

// effort (low | medium | high | xhigh | max) → thinkingLevel de Gemini (minimal | low | medium | high).
const THINKING = { minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high' };

/* ---------- Erreurs ---------- */

export class ProviderError extends Error {
  /** @param {{provider: string, kind: string, message: string, status?: number, detail?: string, retryAfter?: number}} o */
  constructor({ provider, kind, message, status, detail, retryAfter }) {
    super(message);
    this.name = 'ProviderError';
    Object.assign(this, { provider, kind, status, detail, retryAfter });
  }
  get retryable() { return ['rate_limit', 'overloaded', 'server', 'network'].includes(this.kind); }
}

const baseUrl = p => (getEnv(PROVIDERS[p].baseEnv) || PROVIDERS[p].base).replace(/\/+$/, '');

/** Transforme une réponse d'erreur HTTP en ProviderError lisible. */
export function classifyError(provider, status, bodyText = '', headers = {}, model = '') {
  const P = PROVIDERS[provider];
  let j = {}; try { j = JSON.parse(bodyText); } catch {}
  const err = j.error || {};
  const apiType = String(err.type || err.status || '');
  const code = String(err.code ?? '');
  const raw = String(err.message || bodyText || '').trim().slice(0, 400);
  const ra = headers['retry-after'];
  let retryAfter = ra !== undefined && ra !== '' && !isNaN(ra) ? Number(ra) : undefined;
  const retryInfo = (err.details || []).find(d => String(d['@type'] || '').endsWith('RetryInfo'));
  if (retryInfo?.retryDelay) retryAfter = parseFloat(retryInfo.retryDelay) || retryAfter;
  const mk = (kind, message) => new ProviderError({ provider, kind, status, detail: raw, retryAfter, message: `${P.label} : ${message}` });

  const modelMsg = `modèle « ${model} » inconnu ou non accessible avec cette clé. Change "models.${provider}" dans design/design.config.json (ex : ${P.examples}). Vérifie avec : getdesign doctor`;
  const authMsg = `clé ${P.env} refusée (invalide, révoquée ou sans accès). Crée-en une sur ${P.keysUrl} puis mets-la dans .env`;
  const quotaMsg = `quota ou crédit épuisé. Vérifie la facturation : ${P.billingUrl}`;
  const wait = retryAfter > 0 ? ` (réessaie dans ${Math.ceil(retryAfter)} s)` : '';

  if (provider === 'claude') {
    if (status === 401 || apiType === 'authentication_error') return mk('auth', authMsg);
    if (status === 403 || apiType === 'permission_error') return mk('auth', `cette clé n'a pas accès à ce modèle ou à cette fonction (${raw})`);
    if (status === 404 || apiType === 'not_found_error') return mk('model_not_found', modelMsg);
    if (status === 402 || apiType === 'billing_error' || /credit balance/i.test(raw)) return mk('quota', quotaMsg);
    if (status === 429 || apiType === 'rate_limit_error') return mk('rate_limit', `limite de débit atteinte${wait}`);
    if (status === 529 || apiType === 'overloaded_error') return mk('overloaded', 'API surchargée, réessaie dans quelques minutes');
  }
  if (provider === 'gpt') {
    if (status === 401 || code === 'invalid_api_key') return mk('auth', authMsg);
    if (code === 'model_not_found' || status === 404) return mk('model_not_found', modelMsg);
    if (code === 'insufficient_quota' || apiType === 'insufficient_quota') return mk('quota', quotaMsg);
    if (status === 403) return mk('auth', `accès refusé (${raw})`);
    if (status === 429) return mk('rate_limit', `limite de débit atteinte${wait}`);
    if (status === 503 || code === 'server_is_overloaded') return mk('overloaded', 'API surchargée, réessaie dans quelques minutes');
  }
  if (provider === 'gemini') {
    const reason = (err.details || []).map(d => d.reason).find(Boolean) || '';
    if (/API_KEY_INVALID|API key not valid/i.test(reason + raw) || status === 401) return mk('auth', authMsg);
    if (status === 403 || apiType === 'PERMISSION_DENIED') return mk('auth', `accès refusé (${raw})`);
    if (status === 404 || apiType === 'NOT_FOUND') return mk('model_not_found', modelMsg);
    if (status === 429 || apiType === 'RESOURCE_EXHAUSTED') {
      return retryAfter !== undefined && retryAfter <= 90 ? mk('rate_limit', `limite de débit atteinte${wait}`) : mk('quota', `quota atteint (${raw.slice(0, 160)}). Vérifie : ${P.billingUrl}`);
    }
    if (status === 503 || apiType === 'UNAVAILABLE') return mk('overloaded', 'API surchargée, réessaie dans quelques minutes');
  }
  if (status >= 500) return mk('server', `erreur serveur ${status}${raw ? ` (${raw.slice(0, 200)})` : ''}`);
  return mk('bad_request', `requête refusée (${status}) : ${raw || 'sans détail'}`);
}

/* ---------- HTTP + SSE ---------- */

/**
 * Requête HTTP(S) sans dépendance. Résout avec la réponse (IncomingMessage) dès les en-têtes.
 * Le délai total est contrôlé par `deadline` (timestamp) : la requête est détruite au-delà.
 */
function request(url, { method = 'POST', headers = {}, body, deadline }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'http:' ? http : https;
    const data = body === undefined ? undefined : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const req = lib.request(u, { method, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, res => {
      clearTimeout(t);
      const t2 = setTimeout(() => res.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), Math.max(deadline - Date.now(), 1));
      res.on('close', () => clearTimeout(t2));
      resolve(res);
    });
    const t = setTimeout(() => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), Math.max(deadline - Date.now(), 1));
    req.on('error', e => { clearTimeout(t); reject(e); });
    if (data) req.write(data);
    req.end();
  });
}

async function readAll(res) {
  const chunks = [];
  for await (const c of res) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

/** Itère les évènements SSE ({event, data}) d'une réponse. */
export async function* sseEvents(stream) {
  const dec = new TextDecoder();
  let buf = '', event = '', data = [];
  const flush = function* () {
    if (data.length) yield { event: event || 'message', data: data.join('\n') };
    event = ''; data = [];
  };
  for await (const chunk of stream) {
    buf += typeof chunk === 'string' ? chunk : dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n/)) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1));
      if (line === '') { yield* flush(); continue; }
      if (line.startsWith(':')) continue;
      const k = line.indexOf(':');
      const field = k < 0 ? line : line.slice(0, k);
      const value = k < 0 ? '' : line.slice(k + 1).replace(/^ /, '');
      if (field === 'event') event = value; else if (field === 'data') data.push(value);
    }
  }
  if (buf) { const k = buf.indexOf(':'); if (buf.slice(0, k) === 'data') data.push(buf.slice(k + 1).trim()); }
  yield* flush();
}

const networkError = (provider, e, model) => new ProviderError({
  provider, kind: e.code === 'ETIMEDOUT' ? 'timeout' : 'network', detail: e.message,
  message: e.code === 'ETIMEDOUT'
    ? `${PROVIDERS[provider].label} : pas de réponse complète dans le délai imparti (${model}). Augmente "timeoutMinutes" dans design.config.json ou simplifie la demande.`
    : `${PROVIDERS[provider].label} : connexion impossible (${e.code || e.message}). Vérifie ta connexion internet ou un proxy.`,
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Ouvre la requête et réessaie (2 fois) sur surcharge, limite de débit ou coupure réseau. */
async function open(provider, model, url, opts, { retries = 2, onRetry = () => {} } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try { res = await request(url, opts); }
    catch (e) {
      const err = networkError(provider, e, model);
      if (err.kind === 'network' && attempt < retries) { onRetry(err, 2000 * 3 ** attempt); await sleep(2000 * 3 ** attempt); continue; }
      throw err;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) return res;
    const text = await readAll(res).catch(() => '');
    const err = classifyError(provider, res.statusCode, text, res.headers, model);
    if (err.retryable && attempt < retries) {
      const ms = Math.min((err.retryAfter ?? 2 * 3 ** attempt) * 1000, 60_000);
      onRetry(err, ms); await sleep(ms); continue;
    }
    throw err;
  }
}

/* ---------- Génération ---------- */

/**
 * @param {'claude'|'gpt'|'gemini'} provider
 * @param {{system: string, prompt: string, images?: {mime,data,label}[], model?: string, maxTokens?: number,
 *          effort?: string, timeoutMs?: number, onRetry?: Function, temperature?: number,
 *          onUsage?: (u: {in: number, out: number}) => void}} req
 *   temperature : Gemini seulement (Google recommande ≥ 1.0 ; on monte au-dessus pour diverger).
 *   onUsage : tokens réellement facturés (entrée, sortie + réflexion), quand l'API les donne.
 * @returns {Promise<string>} le texte produit
 */
export async function generate(provider, { system, prompt, images = [], model, maxTokens, effort = 'high', timeoutMs = 15 * 60_000, onRetry, temperature, onUsage = () => {} }) {
  const P = PROVIDERS[provider];
  if (!P) throw new ProviderError({ provider, kind: 'bad_request', message: `Fournisseur inconnu : ${provider} (claude, gpt ou gemini)` });
  const key = getEnv(P.env);
  if (!key) throw new ProviderError({ provider, kind: 'missing_key', message: `${P.label} : clé ${P.env} absente. Ajoute-la dans le fichier .env à la racine du projet (clé : ${P.keysUrl}).` });
  model ||= DEFAULT_MODELS[provider];
  maxTokens ||= DEFAULT_MAX_TOKENS[provider];
  const deadline = Date.now() + timeoutMs;
  const base = baseUrl(provider);
  const fail = (kind, message, detail) => new ProviderError({ provider, kind, detail, message: `${P.label} : ${message}` });
  const truncated = () => fail('truncated', `réponse coupée à ${maxTokens} tokens. Augmente "maxTokens" dans design.config.json ou découpe la demande.`);

  try {
    if (provider === 'claude') {
      const content = [
        ...images.flatMap(i => [{ type: 'text', text: `Référence : ${i.label}` }, { type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } }]),
        { type: 'text', text: prompt },
      ];
      const body = { model, max_tokens: maxTokens, stream: true, system, messages: [{ role: 'user', content }] };
      if (effort) body.output_config = { effort };
      const headers = { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION };
      if (CLAUDE_FALLBACK_MODELS.has(model)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
      const res = await open(provider, model, `${base}/v1/messages`, { headers, body, deadline }, { onRetry });
      let text = '', stop = null;
      for await (const ev of sseEvents(res)) {
        if (ev.data === '[DONE]') break;
        let d; try { d = JSON.parse(ev.data); } catch { continue; }
        if (d.type === 'content_block_start' && d.content_block?.type === 'fallback') text = ''; // un autre modèle reprend la réponse
        else if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta') text += d.delta.text;
        else if (d.type === 'message_delta' && d.delta?.stop_reason) { stop = d.delta.stop_reason; if (d.usage) onUsage({ in: d.usage.input_tokens || 0, out: d.usage.output_tokens || 0 }); }
        else if (d.type === 'error') throw classifyError(provider, 0, JSON.stringify(d), {}, model);
      }
      if (stop === 'refusal') throw fail('refusal', 'le modèle a refusé la demande. Reformule-la.');
      if (stop === 'max_tokens') throw truncated();
      if (!stop) throw fail('network', 'flux interrompu avant la fin de la réponse.');
      return text;
    }

    if (provider === 'gpt') {
      const content = [
        ...images.flatMap(i => [{ type: 'input_text', text: `Référence : ${i.label}` }, { type: 'input_image', image_url: `data:${i.mime};base64,${i.data}`, detail: 'auto' }]),
        { type: 'input_text', text: prompt },
      ];
      // Depuis GPT-6.2, `instructions` passe après l'input : les consignes stables vont en message developer.
      const body = { model, stream: true, max_output_tokens: maxTokens, input: [{ role: 'developer', content: system }, { role: 'user', content }] };
      if (effort) body.reasoning = { effort };
      const res = await open(provider, model, `${base}/v1/responses`, { headers: { authorization: `Bearer ${key}` }, body, deadline }, { onRetry });
      let text = '', final = null;
      for await (const ev of sseEvents(res)) {
        if (ev.data === '[DONE]') break;
        let d; try { d = JSON.parse(ev.data); } catch { continue; }
        const type = d.type || ev.event;
        if (type === 'response.output_text.delta') text += d.delta || '';
        else if (type === 'response.refusal.done') throw fail('refusal', `le modèle a refusé la demande (${String(d.refusal || '').slice(0, 200)}).`);
        else if (['response.completed', 'response.incomplete', 'response.failed'].includes(type)) final = d.response || {};
        else if (type === 'error') throw classifyError(provider, 0, JSON.stringify({ error: d.error || d }), {}, model);
      }
      if (!final) throw fail('network', 'flux interrompu avant la fin de la réponse.');
      if (final.usage) onUsage({ in: final.usage.input_tokens || 0, out: final.usage.output_tokens || 0 });
      if (final.status === 'failed') throw classifyError(provider, 0, JSON.stringify({ error: final.error || {} }), {}, model);
      if (final.status === 'incomplete') {
        if (final.incomplete_details?.reason === 'content_filter') throw fail('refusal', 'réponse bloquée par le filtre de contenu.');
        throw truncated();
      }
      return text || outputText(final);
    }

    if (provider === 'gemini') {
      const parts = [
        ...images.flatMap(i => [{ text: `Référence : ${i.label}` }, { inlineData: { mimeType: i.mime, data: i.data } }]),
        { text: prompt },
      ];
      const generationConfig = { maxOutputTokens: maxTokens };
      if (typeof temperature === 'number') generationConfig.temperature = Math.max(0, Math.min(2, temperature));
      if (effort && THINKING[effort]) generationConfig.thinkingConfig = { thinkingLevel: THINKING[effort] };
      const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig };
      const url = `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      const res = await open(provider, model, url, { headers: { 'x-goog-api-key': key }, body, deadline }, { onRetry });
      let text = '', finish = null, usage = null;
      for await (const ev of sseEvents(res)) {
        let d; try { d = JSON.parse(ev.data); } catch { continue; }
        if (d.usageMetadata) usage = d.usageMetadata; // cumulatif : le dernier fait foi
        if (d.error) throw classifyError(provider, d.error.code || 0, JSON.stringify(d), {}, model);
        if (d.promptFeedback?.blockReason) throw fail('refusal', `demande bloquée (${d.promptFeedback.blockReason}).`);
        const c = d.candidates?.[0];
        for (const p of c?.content?.parts || []) if (p.text && !p.thought) text += p.text;
        if (c?.finishReason) finish = c.finishReason;
      }
      if (usage) onUsage({ in: usage.promptTokenCount || 0, out: (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0) });
      if (finish === 'MAX_TOKENS') throw truncated();
      if (finish && !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(finish)) throw fail('refusal', `réponse interrompue (${finish}).`);
      if (!finish && !text) throw fail('network', 'flux interrompu avant la fin de la réponse.');
      return text;
    }
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    throw networkError(provider, e, model);
  }
}

function outputText(r) {
  if (r.output_text) return r.output_text;
  return (r.output || []).filter(o => o.type === 'message')
    .flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
}

/* ---------- Diagnostic ---------- */

/** Vérifie la clé et le modèle de chaque fournisseur sans rien générer (aucun token consommé). */
/**
 * Vérifie une clé et un modèle. Par défaut, simple lecture du modèle (aucun token).
 * live : envoie en plus une demande minuscule, seule façon de voir un quota ou un crédit épuisé
 * (une clé valide sur un compte sans crédit passe la lecture du modèle).
 */
export async function checkProvider(provider, model, { timeoutMs = 20_000, live = false } = {}) {
  const P = PROVIDERS[provider];
  const key = getEnv(P.env);
  if (!key) return { provider, model, ok: false, kind: 'missing_key', message: `clé ${P.env} absente (${P.keysUrl})` };
  const base = baseUrl(provider);
  const m = encodeURIComponent(model);
  const [url, headers] = {
    claude: [`${base}/v1/models/${m}`, { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION }],
    gpt: [`${base}/v1/models/${m}`, { authorization: `Bearer ${key}` }],
    gemini: [`${base}/v1beta/models/${m}`, { 'x-goog-api-key': key }],
  }[provider];
  try {
    const res = await open(provider, model, url, { method: 'GET', headers, deadline: Date.now() + timeoutMs }, { retries: 0 });
    await readAll(res);
    if (live) {
      try {
        await generate(provider, { system: 'Test de connexion getdesign.', prompt: 'Réponds seulement : ok', model, maxTokens: 64, effort: 'low', timeoutMs: Math.max(timeoutMs, 60_000) });
      } catch (e) {
        // Réponse coupée = le modèle a bien répondu : le compte a du crédit.
        if (e.kind !== 'truncated') throw e;
      }
    }
    return { provider, model, ok: true, live };
  } catch (e) {
    return { provider, model, ok: false, kind: e.kind, message: e.message };
  }
}

/** Extrait le premier bloc ```html … ``` (ou le document brut). */
export function extractHtml(text) {
  const m = text.match(/```html\s*([\s\S]*?)```/i) || text.match(/```\s*(<!doctype[\s\S]*?)```/i);
  if (m) return m[1].trim();
  const i = text.search(/<!doctype html|<html/i);
  return i >= 0 ? text.slice(i).trim() : text.trim();
}

/** Fournisseur pour une tâche unique (critique, fusion, composants) : le juge s'il est actif et a sa clé, sinon un actif. */
export function pickProvider(config = {}, models = { ...DEFAULT_MODELS, ...(config.models || {}) }) {
  const ready = availableProviders(), active = activeProviders(config);
  return [models.judge, ...active].find(p => active.includes(p) && ready.includes(p)) || null;
}

/** Message quand aucun fournisseur actif n'a sa clé (Gemini seul par défaut). */
export function missingKeyMessage(config = {}) {
  const active = activeProviders(config);
  const envs = active.map(p => PROVIDERS[p].env).join(', ');
  return `Clé API absente : ${envs}. Ajoute-la dans le fichier .env à la racine du projet${active.includes('gemini') ? ` (clé gratuite : ${PROVIDERS.gemini.keysUrl})` : ''}, puis vérifie avec : getdesign doctor`;
}
