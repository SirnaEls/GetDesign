// Comparaison multi-modèles, pensée pour DIVERGER puis laisser l'utilisateur choisir.
//
// Pourquoi : envoyer le même prompt très directif aux trois modèles, puis fusionner, donne trois fois
// la même réponse médiane, encore lissée par la fusion. Ici :
//   1. Lectures (séquentielles) : chaque modèle écrit sa lecture du contexte (références d'ancrage,
//      structure, palette, typo, images, mouvement, signature). Le 2e voit la 1re, le 3e voit les deux,
//      et doit proposer une AUTRE lecture défendable. On n'impose aucune personnalité : on interdit
//      seulement les doublons. L'ordre change à chaque comparaison.
//   2. Rendu (parallèle) : chaque modèle rend sa propre lecture en HTML.
//   3. Captures : chaque proposition est rendue dans un vrai navigateur (PNG), au format de la demande.
//   4. Critique : le juge compare les rendus axe par axe. Il ne fusionne PAS.
//   5. Fusion à la demande (fuse) : uniquement ce que l'utilisateur a choisi de garder.
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, normalize, sep, extname } from 'node:path';
import { buildContext, moodboardImages, readConfig, loadEnv, readJson, tokensAreTemplate } from './context.js';
import { buildTokens } from './tokens.js';
import { generate, extractHtml, DEFAULT_MODELS, PROVIDERS, availableProviders } from './models.js';
import { captureScreenshot, findBrowser } from './importer.js';
import { familyCatalogue, familyGuidance, findFamily } from './library.js';
import { tasteForPrompt, explorationBrief } from './taste.js';
import { critiqueProposal, retryBrief } from './critic.js';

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

/* ---------- Prompts ---------- */

// Pas de noms de marques « à imiter » : ils tirent toutes les propositions vers le même look.
const BASE = `Tu es designer produit senior. Le contexte du projet (brief, vision, parcours, règles, références brutes avec leurs patterns, images) est ta matière première : tu le lis, tu l'interprètes, tu prends position. Les règles du projet et la liste anti-slop de rules.md sont des garde-fous, pas un style à appliquer.`;

const READING_SYSTEM = `${BASE}

Étape 1 sur 2 : tu n'écris pas encore d'interface. Tu écris ta LECTURE du contexte pour la demande : la direction que tu vas rendre, justifiée par les références et le brief.

Réponds uniquement par un bloc \`\`\`json avec ces champs :
{
  "nom": "2 à 4 mots qui décrivent la lecture (pas un nom de marque)",
  "famille": "id d'une famille du catalogue fourni (minimal, editorial…), ou « autre : nom » si aucune ne convient",
  "these": "une phrase : ce que l'écran doit faire ressentir et par quel moyen",
  "ancrages": [{ "reference": "titre exact d'une référence retenue", "ce_que_j_en_prends": "précis et mesurable" }],
  "structure": { "archetype": "l'organisation de l'écran en quelques mots (ex : liste éditoriale, grille de portraits, plein écran, pile de cartes, index alphabétique…)", "de_haut_en_bas": ["zone : contenu, taille, alignement"], "point_focal": "…" },
  "palette": { "--color-bg": "#…", "--color-fg": "#…", "--color-accent": "#…", "…": "rôle de chaque token couleur utilisé" },
  "typographie": { "titres": "famille (Google Fonts ou système), taille, graisse, interlettrage", "corps": "…", "details": "chiffres, labels, arabe…" },
  "images": "comment les images de contenu sont utilisées : taille, forme, recadrage, traitement",
  "mouvement": ["déclencheur → effet, durée, courbe (2 à 4 micro-interactions utiles)"],
  "signature": "le détail qui rend la proposition reconnaissable entre mille",
  "risque": "ce qui peut mal tourner avec cette lecture"
}
2 à 4 ancrages. Chaque choix se justifie par une référence ou par le brief. Les contraintes explicites de la demande s'imposent. Le catalogue de familles est une palette d'options, pas une obligation : choisis celle que ta lecture appelle.`;

const RENDER_SYSTEM = `${BASE}

Étape 2 sur 2 : tu rends ta lecture (fournie plus bas) en une interface. Ta lecture est ton contrat : structure, palette, typographie, images, mouvement et signature doivent s'y voir. Ne la ramène pas vers un design standard ; si un point de ta lecture se révèle faux en le dessinant, corrige-le et dis-le.

Exigences :
- Copy réelle et spécifique au produit, dans la langue du brief. Pas de lorem ipsum ni de formule marketing creuse.
- Variables CSS des tokens partout (var(--color-…), var(--font-…), var(--spacing-…)…) ; les valeurs de ta palette se posent dans un bloc :root, pas en dur dans les règles.
- Images : utilise les images de contenu listées (chemins /design/assets/… tels quels). S'il n'y en a pas, un aplat neutre au bon ratio prévu pour une vraie photo, ou des initiales. Ne dessine jamais le visage ou le portrait d'une personne réelle (illustration, SVG, emoji).
- Mouvement : implémente les micro-interactions de ta lecture (CSS, et un peu de JS si besoin), avec prefers-reduced-motion.
- États utiles visibles (en cours de lecture, sélection, focus), contrastes WCAG AA, cibles ≥ 44 px sur mobile.

Format : un seul fichier HTML autonome dans un bloc \`\`\`html. Dans le <head>, mets exactement <link rel="stylesheet" href="/tokens.css">, puis le <link> Google Fonts de ta typographie si besoin, puis ton <style>. Aucun framework CSS. Après le bloc, 3 lignes maximum sur ce que tu as dû ajuster par rapport à ta lecture.`;

const CRITIQUE_SYSTEM = `Tu es directeur de création. On te montre plusieurs propositions pour la même demande, chacune issue d'une lecture différente du même contexte (lecture + rendu réel en capture + code). Ton rôle est d'aider l'utilisateur à CHOISIR, pas de faire une moyenne.

Réponds en Markdown, sans HTML :
## Propositions
Pour chacune : sa lecture en une ligne, ce qu'elle fait mieux que les autres, ses défauts par rapport au brief, aux règles et aux références (précis : quelle zone, quelle valeur). Note /10.
## Axe par axe
Un tableau : structure, palette, typographie, images, mouvement, copy → la proposition la plus forte et pourquoi.
## Sont-elles vraiment différentes ?
Si deux propositions se ressemblent (même structure, même palette), dis lesquelles et sur quoi.
## Combinaisons
2 ou 3 combinaisons qui tiendraient (ex : « structure de X + palette de Y »), et celles qui ne tiendraient pas, avec la raison.`;

const FUSE_SYSTEM = `${BASE}

L'utilisateur a comparé plusieurs propositions et dit précisément ce qu'il garde de chacune. Tu construis la combinaison qu'il a choisie, et rien d'autre :
- Prends chaque axe dans la proposition indiquée. N'emprunte rien à une proposition rejetée.
- Garde le caractère de la proposition qui donne la structure (sa signature) : n'adoucis pas, ne fais pas la moyenne.
- Respecte ses commentaires.
Format : un seul fichier HTML autonome dans un bloc \`\`\`html, avec <link rel="stylesheet" href="/tokens.css"> dans le <head>. Après le bloc, 3 lignes maximum sur les arbitrages faits.`;

/* ---------- Outils ---------- */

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
const words = s => new Set(String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2));
const jaccard = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let i = 0; for (const w of A) if (B.has(w)) i++; return i / (A.size + B.size - i); };

/** Extrait la lecture JSON d'une réponse (bloc ```json ou premier objet). */
export function parseReading(text) {
  const raw = text.match(/```json\s*([\s\S]*?)```/i)?.[1] || text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  try { const r = JSON.parse(raw); if (r && typeof r === 'object') return r; } catch {}
  return null;
}

/**
 * Deux lectures sont-elles trop proches ? Même archétype de structure, ou mêmes ancrages.
 * @returns {string} la raison, ou '' si elles sont distinctes
 */
export function tooClose(a, b) {
  if (!a || !b) return '';
  const fa = findFamily(a.famille)?.id, fb = findFamily(b.famille)?.id;
  if (fa && fa === fb) return `même famille de design (« ${findFamily(b.famille).name} »)`;
  const arch = r => r.structure?.archetype || '';
  if (arch(a) && arch(b) && jaccard(arch(a), arch(b)) >= 0.5) return `même archétype de structure (« ${arch(b)} »)`;
  const anchors = r => (r.ancrages || []).map(x => x.reference || '').join(' | ');
  const A = new Set((a.ancrages || []).map(x => String(x.reference || '').toLowerCase().trim()).filter(Boolean));
  const B = (b.ancrages || []).map(x => String(x.reference || '').toLowerCase().trim()).filter(Boolean);
  if (A.size && B.length && B.filter(x => A.has(x)).length / Math.max(A.size, B.length) >= 0.67) return `mêmes références d'ancrage (${anchors(b)})`;
  return '';
}

const readingSummary = (p, r) => r
  ? `- **${PROVIDERS[p]?.label || p}** · « ${r.nom || '?'} »${r.famille ? ` (famille : ${r.famille})` : ''} : ${r.these || ''}\n  Structure : ${r.structure?.archetype || '?'} · Ancrages : ${(r.ancrages || []).map(a => a.reference).join(', ') || '?'} · Signature : ${r.signature || '?'}`
  : '';

/** Format de capture : design.config.json → generation.viewport, sinon déduit de la demande (mobile, 390px…). */
export function viewportFor(task, config = {}) {
  const v = config.generation?.viewport;
  if (v?.width) return { width: Number(v.width), height: Number(v.height) || 900 };
  const px = Number(task.match(/\b(3[2-9]\d|4[0-3]\d)\s*px\b/i)?.[1]);
  if (px) return { width: px, height: 844 };
  if (/\b(mobile|pwa|iphone|android|smartphone)\b/i.test(task)) return { width: 390, height: 844 };
  return { width: 1440, height: 900 };
}

/** Serveur statique éphémère : /tokens.css et /design/… comme dans le Studio, pour les captures. */
async function staticServer(dir) {
  const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const p = path === '/tokens.css' ? join(dir, 'build', 'tokens.css') : path.startsWith('/design/') ? normalize(join(dir, path.slice(8))) : null;
    if (!p || !(p === dir || p.startsWith(dir + sep)) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(ok => { server.closeAllConnections?.(); server.close(ok); }) };
}

/** Capture chaque fichier HTML en PNG (même nom). Renvoie les fichiers capturés ; silencieux sans navigateur. */
export const captureVersions = (dir, id, files, viewport, log) => captureFiles(dir, `versions/${id}`, files, viewport, log);

/** Capture des fichiers HTML d'un sous-dossier de design/ (ex : bench/<id>/claude) en PNG. */
export async function captureFiles(dir, rel, files, viewport, log = () => {}) {
  const id = rel;
  if (!files.length || !findBrowser()) return [];
  const srv = await staticServer(dir);
  const done = [];
  try {
    for (const f of files) {
      try {
        await captureScreenshot(`${srv.url}/design/${id}/${f}`, join(dir, ...id.split('/'), f.replace(/\.html$/, '.png')), { ...viewport, timeoutMs: 60_000 });
        done.push(f);
      } catch (e) { log(`⚠ Capture de ${f} : ${e.message}`); }
    }
  } finally { await srv.close(); }
  return done;
}

const pngOf = (vdir, file) => {
  const p = join(vdir, file.replace(/\.html$/, '.png'));
  return existsSync(p) ? { mime: 'image/png', data: readFileSync(p).toString('base64') } : null;
};

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- Comparaison ---------- */

/**
 * @param {{only?: string[], judge?: boolean, images?: boolean, label?: string, diverge?: boolean, capture?: boolean, log?: Function}} opts
 *   diverge false : une seule étape (même demande à chacun, sans lecture préalable).
 */
export async function compare(dir, task, { only, judge = true, images = true, label, diverge = true, capture = true, critic, explore, screen, log = () => {} } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const ready = availableProviders();
  const wanted = (only || ['claude', 'gpt', 'gemini']).filter(p => PROVIDERS[p]);
  const missing = wanted.filter(p => !ready.includes(p));
  if (missing.length) log(`⚠ Ignorés (clé manquante) : ${missing.map(p => PROVIDERS[p].env).join(', ')}`);
  const available = wanted.filter(p => ready.includes(p));
  if (!available.length) throw new Error(`Aucune clé API trouvée pour : ${wanted.join(', ')}. Ajoute ANTHROPIC_API_KEY, OPENAI_API_KEY et/ou GEMINI_API_KEY dans le fichier .env à la racine du projet, puis vérifie avec : getdesign doctor`);
  // L'ordre décide qui lit en premier : il change à chaque fois (ou fixé par generation.order).
  const order = Array.isArray(config.generation?.order) ? config.generation.order.filter(p => available.includes(p)) : [];
  const providers = order.length ? [...order, ...available.filter(p => !order.includes(p))] : shuffle(available);

  if (!existsSync(join(dir, 'build', 'tokens.css'))) await buildTokens(dir);
  const tokensMode = config.generation?.tokens || (tokensAreTemplate(dir) ? 'open' : 'strict');
  const context = buildContext(dir, { tokensMode });
  const imgs = images ? moodboardImages(dir, { task }) : [];
  const ctx = `# Contexte design du projet\n\n${context}\n\n# Demande\n\n${task}`;
  if (tokensMode === 'open') log('ℹ Tokens encore par défaut : chaque proposition définit sa propre palette.');

  const { id, vdir } = createVersionDir(dir, label || screen || task);
  const meta = { task, ...(label ? { label } : {}), ...(screen ? { screen } : {}), createdAt: new Date().toISOString(), mode: diverge ? 'diverge' : 'direct', order: providers, tokens: tokensMode, models: {}, status: {}, images: imgs.length, readings: {} };
  const save = () => writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  writeFileSync(join(vdir, 'prompt.md'), `# Demande\n\n${task}\n`);
  const fail = (p, e, step) => {
    meta.status[p] = 'error';
    meta.errors = { ...(meta.errors || {}), [p]: `${step ? step + ' : ' : ''}${String(e.message || e).slice(0, 500)}` };
    if (e.kind) meta.errorKinds = { ...(meta.errorKinds || {}), [p]: e.kind };
    log(e.provider ? `✖ ${e.message}` : `✖ ${PROVIDERS[p].label} : ${e.message}`);
  };
  // Arrêt (Ctrl+C, kill) : les étapes en cours passent à "interrupted" au lieu de rester en cours pour toujours.
  const onStop = sig => {
    for (const [k, v] of Object.entries(meta.status)) if (v === 'running' || v === 'reading') meta.status[k] = 'interrupted';
    try { save(); } catch {}
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', onStop); process.once('SIGTERM', onStop);
  for (const p of providers) { meta.models[p] = models[p]; meta.status[p] = diverge ? 'reading' : 'running'; }
  save();
  log(`→ ${providers.map(p => `${PROVIDERS[p].label} (${models[p]})`).join(', ')}${imgs.length ? ` + ${imgs.length} image(s) du moodboard` : ''}`);

  // 1. Lectures, l'une après l'autre : chacune voit les précédentes et doit s'en distinguer.
  const readings = {};
  // Familles et goût : le catalogue est une palette d'options ; le goût appris (propre au projet) ne va qu'aux
  // lectures « dans le goût ». La dernière lecture est la piste d'exploration : elle l'ignore et change de famille.
  const families = `\n\n# Familles de design (options, pas une consigne)\n\n${familyCatalogue()}`;
  const taste = tasteForPrompt(dir);
  const explorer = diverge && providers.length >= 2 && (explore ?? config.taste?.explore) !== false ? providers.at(-1) : null;
  if (explorer) meta.explore = explorer;
  if (diverge) {
    for (const p of providers) {
      const prior = Object.entries(readings);
      const mine = p === explorer ? explorationBrief(dir, prior.map(([, r]) => r.famille)) : taste ? `\n\n${taste}` : '';
      const others = prior.length
        ? `\n\n# Lectures déjà proposées par d'autres designers\n\n${prior.map(([q, r]) => readingSummary(q, r)).join('\n')}\n\nPropose une AUTRE lecture défendable du même contexte : un autre archétype de structure et d'autres ancrages (ou un autre aspect des mêmes références). Chaque choix doit se justifier par une référence ou par le brief, jamais par la seule envie d'être différent.`
        : '';
      const t0 = Date.now();
      try {
        const ask = extra => generate(p, { system: READING_SYSTEM, prompt: ctx + families + mine + others + extra, images: imgs, model: models[p], ...generationOptions(config, p, log) });
        let r = parseReading(await ask(''));
        if (!r) throw new Error('lecture illisible (JSON attendu).');
        const clash = prior.map(([q, o]) => [q, tooClose(o, r)]).find(([, why]) => why);
        if (clash) {
          log(`↻ ${PROVIDERS[p].label} : trop proche de ${PROVIDERS[clash[0]].label} (${clash[1]}), nouvelle lecture`);
          const again = parseReading(await ask(`\n\nTa première lecture était trop proche de celle de ${PROVIDERS[clash[0]].label} : ${clash[1]}. Repars du contexte et propose une lecture réellement différente sur ce point.`));
          if (again) r = again;
          const still = prior.map(([q, o]) => tooClose(o, r)).find(Boolean);
          if (still) r._proche = still;
        }
        if (p === explorer) r._exploration = true;
        readings[p] = r;
        meta.readings[p] = r;
        meta.status[p] = 'running';
        log(`✓ Lecture ${PROVIDERS[p].label}${p === explorer ? ' (exploration)' : ''} : « ${r.nom || '?'} » · ${r.famille || 'sans famille'} · ${r.structure?.archetype || '?'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      } catch (e) { fail(p, e, 'lecture'); }
      save();
    }
    writeFileSync(join(vdir, 'readings.md'), `# Lectures\n\n${providers.filter(p => readings[p]).map(p => `## ${PROVIDERS[p].label} · ${readings[p].nom || ''}\n\n\`\`\`json\n${JSON.stringify(readings[p], null, 2)}\n\`\`\``).join('\n\n')}\n`);
  }

  // 2. Rendus, en parallèle : chacun rend sa propre lecture.
  const results = {};
  const renderers = diverge ? providers.filter(p => readings[p]) : providers;
  const renderOne = async (p, extra = '') => {
    const guide = diverge ? familyGuidance(readings[p]?.famille, { screen: screen || label }) : { text: '', images: [] };
    const prompt = (diverge ? `${ctx}${guide.text ? `\n\n${guide.text}` : ''}\n\n# Ta lecture (ton contrat)\n\n\`\`\`json\n${JSON.stringify(readings[p], null, 2)}\n\`\`\`` : ctx) + extra;
    const system = diverge ? RENDER_SYSTEM : RENDER_SYSTEM.replace('Étape 2 sur 2 : tu rends ta lecture (fournie plus bas)', 'Fais ta propre lecture du contexte, puis rends-la');
    return generate(p, { system, prompt, images: [...imgs, ...guide.images], model: models[p], ...generationOptions(config, p, log) });
  };
  await Promise.all(renderers.map(async p => {
    const t0 = Date.now();
    try {
      const text = await renderOne(p);
      results[p] = extractHtml(text);
      writeFileSync(join(vdir, `${p}.html`), results[p]);
      meta.status[p] = 'done';
      meta.notes = { ...(meta.notes || {}), [p]: text.split(/```/).pop().trim().slice(0, 1200) };
      log(`✓ ${PROVIDERS[p].label} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (e) { fail(p, e, diverge ? 'rendu' : ''); }
    save();
  }));

  const BROKEN = ['missing_key', 'auth', 'model_not_found', 'quota'];
  // 3. Captures réelles (si un navigateur Chrome/Edge/Chromium est installé).
  const done = Object.keys(results);
  const viewport = viewportFor(task, config);
  if (capture && done.length) {
    const shots = await captureVersions(dir, id, done.map(p => `${p}.html`), viewport, log);
    if (shots.length) { meta.captures = { viewport, files: shots.map(f => f.replace(/\.html$/, '.png')) }; save(); log(`✓ ${shots.length} capture(s) ${viewport.width}×${viewport.height}`); }
    else if (!findBrowser()) log('ℹ Pas de navigateur Chrome/Edge/Chromium : pas de capture, le juge lira le code.');
  }

  // 3 bis. Critique visuelle, proposition par proposition, avant que l'utilisateur ne les voie.
  // generation.critic : "retry" (défaut : une reprise si banale), "flag" (signale seulement), "off".
  const criticMode = critic === false ? 'off' : critic || config.generation?.critic || 'retry';
  const threshold = Number(config.generation?.criticThreshold) || 6;
  const criticBy = [models.judge, ...done].find(p => ready.includes(p) && !BROKEN.includes(meta.errorKinds?.[p]));
  if (criticMode !== 'off' && done.length && criticBy) {
    meta.critic = {};
    log(`→ Critique visuelle par ${PROVIDERS[criticBy].label} (chaque proposition contre sa propre lecture)…`);
    await Promise.all(done.map(async p => {
      const judgeIt = () => critiqueProposal(criticBy, { html: results[p], png: pngOf(vdir, `${p}.html`), reading: readings[p], task, model: models[criticBy], options: generationOptions(config, criticBy, log) });
      try {
        let c = await judgeIt();
        const first = c;
        if (criticMode === 'retry' && c.banal >= threshold) {
          log(`↻ ${PROVIDERS[p].label} jugée banale (${c.banal}/10) : nouvelle version qui garde sa lecture`);
          mkdirSync(join(vdir, '_avant-critique'), { recursive: true });
          writeFileSync(join(vdir, '_avant-critique', `${p}.html`), results[p]);
          const text = await renderOne(p, retryBrief(c));
          results[p] = extractHtml(text);
          writeFileSync(join(vdir, `${p}.html`), results[p]);
          if (capture) await captureVersions(dir, id, [`${p}.html`], viewport, log);
          c = { ...(await judgeIt()), avant: first.banal };
        }
        meta.critic[p] = { banal: c.banal, signes: c.signes || [], signals: c.signals || [], propre: c.ce_qui_est_propre || '', correctif: c.correctif || '', ...(c.avant !== undefined ? { avant: c.avant } : {}) };
        log(`${c.banal >= threshold ? '⚠' : '✓'} ${PROVIDERS[p].label} : banal ${c.banal}/10${c.avant !== undefined ? ` (avant reprise : ${c.avant}/10)` : ''}`);
      } catch (e) { log(`⚠ Critique visuelle de ${PROVIDERS[p].label} : ${e.message}`); }
      save();
    }));
  }

  // 4. Critique comparative (pas de fusion). Le juge choisi, sinon un fournisseur qui a répondu ;
  // s'il échoue pour une raison qui ne passera pas en réessayant (crédit, clé, modèle), le suivant prend le relais.
  const broken = p => BROKEN.includes(meta.errorKinds?.[p]);
  const judges = [...new Set([models.judge, ...done])].filter(p => ready.includes(p) && !broken(p));
  if (judge && done.length >= 2 && judges.length) {
    const shots = done.map(p => ({ p, img: pngOf(vdir, `${p}.html`) })).filter(x => x.img).map(x => ({ ...x.img, label: `Rendu de la proposition ${PROVIDERS[x.p].label}` }));
    const props = done.map(p => `## Proposition ${PROVIDERS[p].label}\n\n${readings[p] ? `Lecture :\n\`\`\`json\n${JSON.stringify(readings[p], null, 2)}\n\`\`\`\n\n` : ''}Code :\n\`\`\`html\n${results[p]}\n\`\`\``).join('\n\n');
    for (const [i, judgeProvider] of judges.entries()) {
      meta.status.critique = 'running'; meta.models.critique = `${models[judgeProvider]} (juge)`; save();
      log(`→ Critique par ${PROVIDERS[judgeProvider].label}…`);
      try {
        const text = await generate(judgeProvider, {
          system: CRITIQUE_SYSTEM, model: models[judgeProvider], images: shots, ...generationOptions(config, judgeProvider, log),
          prompt: `# Contexte design du projet\n\n${context}\n\n# Demande\n\n${task}\n\n# Propositions${shots.length ? ' (captures jointes)' : ''}\n\n${props}`,
        });
        writeFileSync(join(vdir, 'judge.md'), text.replace(/```html[\s\S]*?```/gi, '').trim() + '\n');
        meta.status.critique = 'done';
        if (meta.errors?.critique) delete meta.errors.critique;
        log('✓ Critique (judge.md). Garde ou rejette chaque proposition, puis : getdesign fuse');
        save();
        break;
      } catch (e) {
        meta.status.critique = 'error';
        meta.errors = { ...(meta.errors || {}), critique: String(e.message || e).slice(0, 500) };
        log(`✖ Critique : ${e.message}`);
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

/* ---------- Fusion choisie ---------- */

/** "structure:gemini, palette:claude" → [{axis:'structure', provider:'gemini'}…] (fournisseur ou nom de fichier). */
export function parsePicks(s = '') {
  return String(s).split(/[,;\n]+/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.+?)\s*[:=]\s*(.+)$/);
    if (!m) throw new Error(`Choix illisible : « ${x} ». Format : axe:modèle, ex : structure:gemini,palette:claude`);
    return { axis: m[1].trim(), from: m[2].trim().toLowerCase().replace(/\.html$/, '') };
  });
}

/** Dossier de version : id exact, début d'id, ou "latest". */
export function findVersion(dir, ref = 'latest') {
  const vroot = join(dir, 'versions');
  const ids = existsSync(vroot) ? readdirSync(vroot).filter(n => existsSync(join(vroot, n, 'meta.json'))) : [];
  if (!ids.length) throw new Error('Aucune comparaison dans design/versions.');
  if (!ref || ref === 'latest') return ids.map(n => [n, readJson(join(vroot, n, 'meta.json'), {}).createdAt || n]).sort((a, b) => b[1].localeCompare(a[1]))[0][0];
  const hits = ids.filter(n => n === ref || n.startsWith(ref) || n.includes(ref));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `Version ambiguë : ${hits.join(', ')}` : `Version introuvable : ${ref}`);
}

/**
 * Construit la combinaison choisie par l'utilisateur. Sans --keep explicite, garde les propositions
 * marquées « garder » dans le Studio et exclut les rejetées.
 * @param {{keep?: string, note?: string, log?: Function}} opts
 */
export async function fuse(dir, versionRef, { keep = '', note = '', capture = true, log = () => {} } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const id = findVersion(dir, versionRef);
  const vdir = join(dir, 'versions', id);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const fb = meta.feedback || {};
  const exists = f => existsSync(join(vdir, f));
  const picks = parsePicks(keep);
  for (const k of picks) if (!exists(`${k.from}.html`)) throw new Error(`Pas de proposition « ${k.from} » dans ${id}.`);
  const rejected = Object.entries(fb).filter(([, v]) => v.verdict === 'reject').map(([f]) => f.replace(/\.html$/, ''));
  const kept = Object.entries(fb).filter(([, v]) => v.verdict === 'keep').map(([f]) => f.replace(/\.html$/, ''));
  const sources = [...new Set(picks.length ? picks.map(k => k.from) : kept)].filter(f => exists(`${f}.html`));
  if (!sources.length) throw new Error('Rien à fusionner : dis ce que tu gardes (--keep "structure:gemini,palette:claude") ou marque des propositions « Garder » dans le Studio.');
  const clash = picks.find(k => rejected.includes(k.from));
  if (clash) log(`⚠ ${clash.from} est marquée « rejetée » dans le Studio, mais tu la cites : je la prends quand même pour « ${clash.axis} ».`);

  const ready = availableProviders();
  const fuser = [models.judge, 'claude', 'gpt', 'gemini'].find(p => ready.includes(p));
  if (!fuser) throw new Error('Aucune clé API disponible pour la fusion.');
  const comments = Object.entries(fb).filter(([, v]) => v.comment).map(([f, v]) => `- ${f}${v.verdict ? ` (${v.verdict === 'keep' ? 'gardée' : 'rejetée'})` : ''} : ${v.comment}`).join('\n');
  const choice = picks.length
    ? picks.map(k => `- ${k.axis} : de la proposition ${k.from}`).join('\n')
    : `- Propositions gardées : ${sources.join(', ')} (prends le meilleur de chacune, la première donne la structure)`;
  const props = sources.map(f => `## Proposition ${f}\n\n${meta.readings?.[f] ? `Lecture :\n\`\`\`json\n${JSON.stringify(meta.readings[f], null, 2)}\n\`\`\`\n\n` : ''}\`\`\`html\n${readFileSync(join(vdir, `${f}.html`), 'utf8')}\n\`\`\``).join('\n\n');
  const shots = sources.map(f => pngOf(vdir, `${f}.html`) && { ...pngOf(vdir, `${f}.html`), label: `Rendu de ${f}` }).filter(Boolean);

  let n = 1; while (exists(n === 1 ? 'fusion.html' : `fusion-${n}.html`)) n++;
  const file = n === 1 ? 'fusion.html' : `fusion-${n}.html`;
  meta.status = { ...(meta.status || {}), [file.replace(/\.html$/, '')]: 'running' };
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  log(`→ Fusion par ${PROVIDERS[fuser].label} : ${picks.length ? picks.map(k => `${k.axis}←${k.from}`).join(', ') : sources.join(' + ')}`);
  const text = await generate(fuser, {
    system: FUSE_SYSTEM, model: models[fuser], images: shots, ...generationOptions(config, fuser, log),
    prompt: `# Contexte design du projet\n\n${buildContext(dir, { tokensMode: meta.tokens })}\n\n# Demande initiale\n\n${meta.task}\n\n# Choix de l'utilisateur\n\n${choice}${rejected.length ? `\n- Rejetées (n'en prends rien) : ${rejected.join(', ')}` : ''}${note ? `\n- Consigne : ${note}` : ''}${comments ? `\n\nCommentaires :\n${comments}` : ''}\n\n# Propositions retenues\n\n${props}`,
  });
  writeFileSync(join(vdir, file), extractHtml(text));
  const m2 = readJson(join(vdir, 'meta.json'), meta);
  m2.status = { ...(m2.status || {}), [file.replace(/\.html$/, '')]: 'done' };
  m2.models = { ...(m2.models || {}), [file.replace(/\.html$/, '')]: `${models[fuser]} (fusion)` };
  m2.fusions = [...(m2.fusions || []), { file, picks, sources, note, at: new Date().toISOString() }];
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m2, null, 2) + '\n');
  if (capture) await captureVersions(dir, id, [file], m2.captures?.viewport || viewportFor(meta.task || '', config), log);
  log(`✓ ${file}`);
  return { id, file, dir: vdir };
}
