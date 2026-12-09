// Fausses API Claude, GPT et Gemini partagées par les tests de comparaison, de critique et de banc d'essai.
import { serve, sse } from './helpers.js';

// Système et prompt d'une requête, quel que soit le fournisseur.
export const sysOf = b => b.system || b.input?.[0]?.content || b.systemInstruction?.parts?.[0]?.text || '';
export const promptOf = b => JSON.stringify(b.messages || b.input?.slice(1) || b.contents);
export const reading = (nom, archetype, refs, famille) => '```json\n' + JSON.stringify({ nom, ...(famille ? { famille } : {}), these: 't', ancrages: refs.map(r => ({ reference: r, ce_que_j_en_prends: 'x' })), structure: { archetype, de_haut_en_bas: ['a'] }, signature: nom }) + '\n```';

/** Fausses API : Claude et GPT lisent d'abord la même chose (GPT doit se corriger), Gemini diverge. */
export async function fakeApis({ claudeBroken = false, banal = {}, families = {} } = {}) {
  const calls = [];
  const reply = (provider, e) => {
    const sys = sysOf(e.body), prompt = promptOf(e.body);
    const step = /Étape 1 sur 2/.test(sys) ? 'reading' : /détecteur de banal/.test(sys) ? 'critic' : /CHOISIR/.test(sys) ? 'critique' : /combinaison qu'il a choisie/.test(sys) ? 'fuse' : 'render';
    calls.push({ provider, step, prompt, sys });
    if (step === 'reading') {
      if (families.clash && provider === 'gpt' && !/trop proche/.test(prompt)) return reading('Autre', 'carrousel', ['Spotify'], 'editorial');
      if (provider === 'gpt' && !/trop proche/.test(prompt)) return reading('Liste éditoriale', 'liste éditoriale', ['Overcast'], families.claude);
      return { claude: reading('Liste éditoriale', 'liste éditoriale', ['Overcast'], families.claude), gpt: reading('Plein écran', 'portrait plein écran', ['Apple Music'], families.gpt), gemini: reading('Index', 'index alphabétique dense', ['Linear'], families.gemini) }[provider];
    }
    if (step === 'critic') {
      const who = ['claude', 'gpt', 'gemini'].find(q => new RegExp(`<p>${q}`).test(prompt)) || 'x';
      const retried = /<p>\w+ v2/.test(prompt);
      return '```json\n' + JSON.stringify({ banal: retried ? 2 : banal[who] ?? 1, signes: ['hero : gabarit'], ce_qui_est_propre: 'la liste', correctif: 'assumer la liste', domaines_faibles: ['typographie', 'inconnu'] }) + '\n```';
    }
    if (step === 'critique') return '## Propositions\nGPT 7/10\n```html\n<p>ne doit pas rester</p>\n```';
    if (step === 'fuse') return '```html\n<!doctype html><p>fusion choisie</p>\n```';
    return '```html\n<!doctype html><p>' + provider + (/Retour du critique/.test(prompt) ? ' v2' : '') + '</p>\n```\nAjusté : rien.';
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
