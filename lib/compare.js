import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildContext, moodboardImages, readConfig, loadEnv } from './context.js';
import { buildTokens } from './tokens.js';
import { generate, extractHtml, DEFAULT_MODELS, PROVIDERS, availableProviders } from './models.js';

/** Réglages de génération : design.config.json → "generation" { effort, maxTokens: {claude,gpt,gemini}, timeoutMinutes }. */
export function generationOptions(config, provider, log = () => {}) {
  const g = config.generation || {};
  const mt = typeof g.maxTokens === 'object' ? g.maxTokens?.[provider] : g.maxTokens;
  return {
    effort: g.effort === undefined ? 'high' : g.effort || undefined,
    maxTokens: Number(mt) || undefined,
    timeoutMs: (Number(g.timeoutMinutes) || 15) * 60_000,
    onRetry: (err, ms) => log(`↻ ${err.message} · nouvel essai dans ${Math.round(ms / 1000)} s`),
  };
}

const SYSTEM = `Tu es un directeur artistique et designer produit senior. Tu produis des interfaces au niveau des meilleurs studios (Linear, Vercel, Stripe, Teenage Engineering, Pentagram), jamais du "AI slop".

Le contexte design du projet (brief, vision, règles, moodboard, tokens) est la source de vérité. Tu le respectes strictement :
- Utilise UNIQUEMENT les variables CSS des tokens (var(--color-…), var(--font-…), var(--spacing-…), var(--radius-…)…). Aucune couleur ou police hors tokens.
- Applique les règles du design system et la liste anti-slop de rules.md.
- Copy réaliste et spécifique au produit, en français sauf indication contraire. Pas de lorem ipsum, pas de "Unlock the power of…".
- Hiérarchie typographique nette, grille et rythme d'espacement cohérents, contrastes WCAG AA.
- Le moodboard sert de base : reprends concrètement les patterns notés "keep" des références (structure, densité, rythme, composants), pas seulement leurs couleurs, et évite ceux notés "avoid".
- Ne dessine jamais le visage ou le portrait d'une personne réelle (illustration, SVG, emoji) : utilise des initiales, un monogramme ou une zone neutre prévue pour une vraie photo.

Format de sortie : un seul fichier HTML autonome dans un bloc \`\`\`html. Le <head> contient déjà les tokens : insère exactement la balise <link rel="stylesheet" href="/tokens.css"> puis ton <style>. Pas de framework CSS externe, pas d'images externes (utilise des formes CSS/SVG inline si besoin). Après le bloc, 3 à 5 lignes maximum sur tes choix.`;

const JUDGE_SYSTEM = `Tu es directeur de création. On te donne le contexte design d'un projet et plusieurs propositions HTML pour la même demande, faites par des modèles différents.

1. Évalue chaque version (note /10) sur : fidélité à la vision et au moodboard, respect des tokens et règles, hiérarchie et typographie, originalité sans slop, qualité de la copy, accessibilité.
2. Dis précisément ce qu'il faut garder de chacune (ex : "la grille et le hero de Gemini, la typo de Claude, la section pricing de GPT").
3. Produis une version FUSIONNÉE qui combine le meilleur et corrige les défauts. Même contraintes : tokens uniquement, <link rel="stylesheet" href="/tokens.css">, un seul fichier HTML autonome.

Format : d'abord ton analyse en Markdown (titre "## Analyse"), puis la version fusionnée dans un bloc \`\`\`html.`;

/**
 * Crée un dossier de version unique : date-heure + slug du libellé (ou de la demande).
 * Deux comparaisons lancées la même minute avec un début de demande identique
 * n'écrivent plus dans le même dossier : la seconde reçoit -2, -3…
 */
export function createVersionDir(dir, name) {
  const base = `${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}-${slug(name || '') || 'version'}`;
  mkdirSync(join(dir, 'versions'), { recursive: true });
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}-${n}`;
    try { mkdirSync(join(dir, 'versions', id)); return { id, vdir: join(dir, 'versions', id) }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}

const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export async function compare(dir, task, { only, judge = true, images = true, label, log = () => {} } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const ready = availableProviders();
  const wanted = (only || ['claude', 'gpt', 'gemini']).filter(p => PROVIDERS[p]);
  const providers = wanted.filter(p => ready.includes(p));
  const missing = wanted.filter(p => !ready.includes(p));
  if (missing.length) log(`⚠ Ignorés (clé manquante) : ${missing.map(p => PROVIDERS[p].env).join(', ')}`);
  if (!providers.length) throw new Error(`Aucune clé API trouvée pour : ${wanted.join(', ')}. Ajoute ANTHROPIC_API_KEY, OPENAI_API_KEY et/ou GEMINI_API_KEY dans le fichier .env à la racine du projet, puis vérifie avec : getdesign doctor`);

  if (!existsSync(join(dir, 'build', 'tokens.css'))) await buildTokens(dir);
  const context = buildContext(dir);
  const imgs = images ? moodboardImages(dir) : [];
  const prompt = `# Contexte design du projet\n\n${context}\n\n# Demande\n\n${task}`;

  const { id, vdir } = createVersionDir(dir, label || task);
  const meta = { task, ...(label ? { label } : {}), createdAt: new Date().toISOString(), models: {}, status: {}, images: imgs.length };
  const save = () => writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  // Arrêt (Ctrl+C, kill) : les étapes en cours passent à "interrupted" au lieu de rester "running" pour toujours.
  const onStop = sig => {
    for (const [k, v] of Object.entries(meta.status)) if (v === 'running') meta.status[k] = 'interrupted';
    try { save(); } catch {}
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onStop); process.once('SIGTERM', onStop);
  writeFileSync(join(vdir, 'prompt.md'), `# Demande\n\n${task}\n`);
  for (const p of providers) { meta.models[p] = models[p]; meta.status[p] = 'running'; }
  save();
  log(`→ ${providers.map(p => `${PROVIDERS[p].label} (${models[p]})`).join(', ')}${imgs.length ? ` + ${imgs.length} image(s) du moodboard` : ''}`);

  const results = {};
  await Promise.all(providers.map(async p => {
    const t0 = Date.now();
    try {
      const text = await generate(p, { system: SYSTEM, prompt, images: imgs, model: models[p], ...generationOptions(config, p, log) });
      results[p] = extractHtml(text);
      writeFileSync(join(vdir, `${p}.html`), results[p]);
      meta.status[p] = 'done';
      meta.notes = { ...(meta.notes || {}), [p]: text.split(/```/).pop().trim().slice(0, 1200) };
      log(`✓ ${PROVIDERS[p].label} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) {
      meta.status[p] = 'error';
      meta.errors = { ...(meta.errors || {}), [p]: String(e.message || e).slice(0, 500) };
      if (e.kind) meta.errorKinds = { ...(meta.errorKinds || {}), [p]: e.kind };
      log(e.provider ? `✖ ${e.message}` : `✖ ${PROVIDERS[p].label} : ${e.message}`);
    }
    save();
  }));

  const done = Object.keys(results);
  // Le juge : celui choisi s'il a une clé et a répondu, sinon un fournisseur qui a répondu.
  // S'il échoue pour une raison qui ne passera pas en réessayant (crédit, clé, modèle), le suivant prend le relais.
  const BROKEN = ['missing_key', 'auth', 'model_not_found', 'quota'];
  const broken = p => BROKEN.includes(meta.errorKinds?.[p]);
  const judges = [...new Set([models.judge, ...done])].filter(p => ready.includes(p) && !broken(p));
  if (judge && done.length >= 2 && judges.length) {
    const versions = done.map(p => `## Version ${PROVIDERS[p].label}\n\n\`\`\`html\n${results[p]}\n\`\`\``).join('\n\n');
    for (const [i, judgeProvider] of judges.entries()) {
      meta.status.fusion = 'running'; meta.models.fusion = `${models[judgeProvider]} (juge)`; save();
      log(`→ Fusion par ${PROVIDERS[judgeProvider].label}…`);
      try {
        const text = await generate(judgeProvider, {
          system: JUDGE_SYSTEM, model: models[judgeProvider], images: imgs, ...generationOptions(config, judgeProvider, log),
          prompt: `# Contexte design du projet\n\n${context}\n\n# Demande initiale\n\n${task}\n\n# Propositions\n\n${versions}`,
        });
        writeFileSync(join(vdir, 'fusion.html'), extractHtml(text));
        writeFileSync(join(vdir, 'judge.md'), text.replace(/```html[\s\S]*?```/i, '_(version fusionnée : fusion.html)_').trim() + '\n');
        meta.status.fusion = 'done';
        if (meta.errors?.fusion) delete meta.errors.fusion;
        log('✓ Fusion');
        save();
        break;
      } catch (e) {
        meta.status.fusion = 'error';
        meta.errors = { ...(meta.errors || {}), fusion: String(e.message || e).slice(0, 500) };
        log(`✖ Fusion : ${e.message}`);
        save();
        const next = judges[i + 1];
        if (!next || !BROKEN.includes(e.kind)) break;
        log(`↻ Le juge passe à ${PROVIDERS[next].label}`);
      }
    }
  }
  process.off('SIGINT', onStop); process.off('SIGTERM', onStop);
  return { id, dir: vdir, meta };
}
