// Appels directs aux API (fetch natif, aucune dépendance). Les modèles sont surchargeables
// dans design/design.config.json → "models".
export const DEFAULT_MODELS = {
  claude: 'claude-opus-5-5',
  gpt: 'gpt-6.2-astra',
  gemini: 'gemini-3.1-pro-preview',
  judge: 'claude', // fournisseur qui fusionne : claude | gpt | gemini
};

export const PROVIDERS = {
  claude: { label: 'Claude', env: 'ANTHROPIC_API_KEY' },
  gpt: { label: 'GPT', env: 'OPENAI_API_KEY' },
  gemini: { label: 'Gemini', env: 'GEMINI_API_KEY' },
};

export function availableProviders() {
  return Object.entries(PROVIDERS).filter(([, p]) => process.env[p.env]).map(([k]) => k);
}

async function post(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

/**
 * @param {'claude'|'gpt'|'gemini'} provider
 * @param {{system: string, prompt: string, images?: {mime,data,label}[], model?: string, maxTokens?: number}} req
 */
export async function generate(provider, { system, prompt, images = [], model, maxTokens = 16000 }) {
  const key = process.env[PROVIDERS[provider]?.env];
  if (!key) throw new Error(`Clé ${PROVIDERS[provider]?.env} absente`);

  if (provider === 'claude') {
    const content = [
      ...images.flatMap(i => [{ type: 'text', text: `Référence : ${i.label}` }, { type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } }]),
      { type: 'text', text: prompt },
    ];
    const res = await post('https://api.anthropic.com/v1/messages',
      { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] });
    return res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  }

  if (provider === 'gpt') {
    const content = [
      ...images.flatMap(i => [{ type: 'input_text', text: `Référence : ${i.label}` }, { type: 'input_image', image_url: `data:${i.mime};base64,${i.data}` }]),
      { type: 'input_text', text: prompt },
    ];
    const res = await post('https://api.openai.com/v1/responses',
      { authorization: `Bearer ${key}` },
      { model, instructions: system, max_output_tokens: maxTokens, input: [{ role: 'user', content }] });
    if (res.output_text) return res.output_text;
    return (res.output || []).filter(o => o.type === 'message')
      .flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  }

  if (provider === 'gemini') {
    const parts = [
      ...images.flatMap(i => [{ text: `Référence : ${i.label}` }, { inline_data: { mime_type: i.mime, data: i.data } }]),
      { text: prompt },
    ];
    const res = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { 'x-goog-api-key': key },
      { system_instruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens } });
    return (res.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  }

  throw new Error(`Fournisseur inconnu : ${provider}`);
}

/** Extrait le premier bloc ```html … ``` (ou le document brut). */
export function extractHtml(text) {
  const m = text.match(/```html\s*([\s\S]*?)```/i) || text.match(/```\s*(<!doctype[\s\S]*?)```/i);
  if (m) return m[1].trim();
  const i = text.search(/<!doctype html|<html/i);
  return i >= 0 ? text.slice(i).trim() : text.trim();
}
