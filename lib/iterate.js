// Itérations : v1 → v2 → v3… sur une proposition, au fil des retours de l'utilisateur.
//
// Une comparaison donne la v1 (la direction gardée). Ensuite on n'explore plus : on affine. Chaque retour
// (« le lecteur trop petit, l'arabe plus présent, moins de gris ») produit une nouvelle version dans le
// même dossier (v2.html, v3.html…), capturée, avec l'historique des retours dans meta.json → iterations.
// Deux façons de produire une itération :
//   - Gemini (getdesign iterate, bouton « Itérer » du Studio) : il reçoit le contexte, le concept, la
//     version courante (code + capture) et TOUS les retours précédents, pour ne pas défaire ce qui a été réglé ;
//   - Claude Code (skill design-iterate) : il écrit le HTML lui-même, puis l'enregistre avec --file.
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { pickTopics, knowhowBrief } from './knowhow.js';
import { join, resolve } from 'node:path';
import { buildContext, readConfig, loadEnv, readJson } from './context.js';
import { generate, extractHtml, DEFAULT_MODELS, PROVIDERS, modelFor, costOf, pickProvider, missingKeyMessage } from './models.js';
import { findVersion, captureVersions, viewportFor, generationOptions, formatUsd } from './compare.js';
import { copyNeighbors } from './check.js';
import { validateFocus } from './focus.js';

const ITERATE_SYSTEM = `Tu es directeur artistique et designer d'interface du niveau des studios primés. Tu reprends une interface existante, choisie par l'utilisateur, et tu appliques son dernier retour.

Règles :
- Applique le retour pleinement, sans timidité : s'il dit « plus grand », c'est franchement plus grand.
- Garde tout ce qu'il n'a pas remis en cause : structure, signature, palette, typographie, mouvement. On affine une direction, on n'en change pas.
- Ne défais jamais un retour précédent (l'historique est fourni) : chaque version cumule les décisions.
- Profites-en pour monter la finition d'un cran là où c'est cohérent (alignements, rythme, états, micro-détails, courbes d'animation), sans rien ajouter qui contredise le retour.
- Mêmes exigences techniques : <link rel="stylesheet" href="/tokens.css"> dans le <head>, variables CSS dans :root, vraies images /design/assets/…, prefers-reduced-motion, contrastes AA, cibles ≥ 44 px sur mobile.

Format : un seul fichier HTML autonome dans un bloc \`\`\`html. Après le bloc, 2 à 4 lignes : ce que tu as changé, point par point.`;

const pngOf = (vdir, file) => {
  const p = join(vdir, file.replace(/\.html$/, '.png'));
  return existsSync(p) ? { mime: 'image/png', data: readFileSync(p).toString('base64') } : null;
};

/** Version de départ par défaut : dernière itération, sinon le choix final, sinon la première gardée. */
export function iterationBase(meta, files) {
  const its = meta.iterations || [];
  if (its.length) return its.at(-1).file;
  if (meta.adopted && files.includes(meta.adopted)) return meta.adopted;
  const kept = Object.entries(meta.feedback || {}).find(([f, v]) => v.verdict === 'keep' && files.includes(f));
  if (kept) return kept[0];
  // Une seule proposition (atelier : getdesign propose) : c'est forcément la base.
  const order = (meta.order || []).map(k => `${k}.html`).filter(f => files.includes(f));
  if (order.length === 1 || meta.mode === 'craft') return order[0] || null;
  return null;
}

/** Prochain numéro : v1 est la base, puis v2, v3… */
export function nextIterationFile(meta, exists) {
  let n = Math.max(1, ...(meta.iterations || []).map(i => i.n || 1)) + 1;
  while (exists(`v${n}.html`)) n++;
  return { n, file: `v${n}.html` };
}

/** Historique lisible (pour le modèle, Claude et le terminal). */
export function iterationHistory(meta) {
  const its = meta.iterations || [];
  if (!its.length) return '';
  return its.map(i => `- v${i.n} (depuis ${i.from}${i.by ? `, par ${i.by}` : ''}) : ${i.feedback || '(sans retour écrit)'}`).join('\n');
}

/**
 * Crée l'itération suivante.
 * @param {string} dir dossier design/
 * @param {string} versionRef version (id, début d'id, latest)
 * @param {{from?: string, feedback: string, file?: string, by?: string, capture?: boolean, log?: Function}} opts
 *   file : HTML déjà écrit (par Claude Code) à enregistrer tel quel ; sinon Gemini le produit.
 */
export async function iterate(dir, versionRef, { from, feedback = '', file, by, capture = true, sansRecherche, log = () => {} } = {}) {
  const id = findVersion(dir, versionRef);
  const vdir = join(dir, 'versions', id);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const exists = f => existsSync(join(vdir, f));
  const files = Object.keys(meta.status || {}).map(k => `${k}.html`).concat((meta.iterations || []).map(i => i.file)).filter(exists);
  const base = from ? (from.endsWith('.html') ? from : `${from}.html`) : iterationBase(meta, files);
  if (!base) throw new Error('Quelle version reprendre ? Choisis ou garde une proposition dans le Studio, ou précise --from gemini-2.');
  if (!exists(base)) throw new Error(`Pas de « ${base} » dans ${id}.`);
  if (!file && !feedback.trim()) throw new Error('Dis ce qu\'il faut changer : getdesign iterate "le lecteur plus grand, l\'arabe plus présent".');
  const { n, file: out } = nextIterationFile(meta, exists);
  const entry = { n, file: out, from: base, feedback: feedback.trim(), at: new Date().toISOString() };

  if (file) {
    const src = resolve(file);
    if (!existsSync(src)) throw new Error(`Fichier introuvable : ${file}`);
    // Une itération écrite par Claude Code passe d'abord par un focus : recherche ciblée + composition.
    if (sansRecherche) entry.focus = { skipped: String(sansRecherche) };
    else {
      const f = validateFocus(dir, src);
      if (!f.ok) throw new Error(`Itération refusée, le focus n'est pas fait :\n  - ${f.why.join('\n  - ')}\n(Pour une correction purement technique : --sans-recherche "raison".)`);
      entry.focus = { fiche: f.fiche.slice(dir.length + 1), refs: f.refs, pattern: f.pattern.slice(0, 400), items: f.items };
    }
    copyFileSync(src, join(vdir, out));
    const nb = copyNeighbors(src, vdir, { log });
    if (nb.length) entry.neighbors = nb;
    entry.by = by || 'claude-code';
    log(`→ ${out} enregistrée (écrite par ${entry.by})`);
  } else {
    loadEnv(dir);
    const config = readConfig(dir);
    const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
    const provider = pickProvider(config, models);
    if (!provider) throw new Error(missingKeyMessage(config));
    const model = modelFor(provider, 'render', models, config);
    const history = iterationHistory(meta);
    const reading = meta.readings?.[base.replace(/\.html$/, '')] || meta.readings?.[(meta.iterations || []).find(i => i.file === base)?.root || ''];
    const shot = pngOf(vdir, base);
    log(`→ ${out} par ${PROVIDERS[provider].label} (${model}) depuis ${base}`);
    let usd = 0;
    const text = await generate(provider, {
      system: ITERATE_SYSTEM, ...generationOptions(config, provider, log), model,
      images: shot ? [{ ...shot, label: `Capture de ${base} (la version actuelle)` }] : [],
      onUsage: u => { usd += costOf(model, u, { pricing: config.pricing }) || 0; },
      prompt: `# Contexte design du projet\n\n${buildContext(dir, { tokensMode: meta.tokens })}\n\n# Demande initiale de l'écran\n\n${meta.task || ''}` +
        (reading ? `\n\n# Lecture de la direction (son contrat)\n\n\`\`\`json\n${JSON.stringify(reading, null, 2)}\n\`\`\`` : '') +
        (history ? `\n\n# Retours déjà appliqués (à ne pas défaire)\n\n${history}` : '') +
        `\n\n# Retour à appliquer maintenant\n\n${feedback.trim()}` + knowhowBrief(pickTopics(feedback)) + `\n\n# Version actuelle (${base})\n\n\`\`\`html\n${readFileSync(join(vdir, base), 'utf8')}\n\`\`\``,
    });
    writeFileSync(join(vdir, out), extractHtml(text));
    entry.by = model;
    entry.changes = text.split(/```/).pop().trim().slice(0, 800);
    entry.cost = Math.round(usd * 10000) / 10000;
    log(`✓ ${out}${usd ? ` · ${formatUsd(usd)}` : ''}`);
  }
  // Racine de la lignée : la proposition d'origine (pour retrouver sa lecture).
  entry.root = (meta.iterations || []).find(i => i.file === base)?.root || base.replace(/\.html$/, '');
  const m2 = readJson(join(vdir, 'meta.json'), meta);
  m2.iterations = [...(m2.iterations || []), entry];
  m2.status = { ...(m2.status || {}), [out.replace(/\.html$/, '')]: 'done' };
  m2.labels = { ...(m2.labels || {}), [out.replace(/\.html$/, '')]: `v${n}` };
  m2.models = { ...(m2.models || {}), [out.replace(/\.html$/, '')]: `${entry.by} (itération)` };
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m2, null, 2) + '\n');
  if (capture) await captureVersions(dir, id, [out], m2.captures?.viewport || viewportFor(m2.task || '', readConfig(dir)), log, { frames: true });
  return { id, file: out, n, from: base, dir: vdir };
}
