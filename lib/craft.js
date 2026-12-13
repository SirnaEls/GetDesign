// Atelier : une seule direction, travaillée en profondeur, au lieu de trois propositions moyennes.
//
// - propose  : enregistre des rendus écrits par Claude Code (sans coût d'API) comme une version du Studio ;
// - critique : juge un rendu posé à côté des références de niveau (les meilleures images du moodboard) ;
// - polish   : boucle critique → itération, N passes, qui s'arrête quand le rendu tient face aux références.
// La critique et le polish passent par Gemini (seul fournisseur gardé) ; sans clé, Claude Code fait la même boucle
// lui-même avec le skill design-craft (il regarde les captures et les références avec getdesign critique --refs).
import { readSignatures } from './signature.js';
import { readUx, uxBrief } from './ux.js';
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve, basename, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { checkUrl, checkCounts, copyNeighbors, formatCheck, serveForCheck } from './check.js';
import { findBrowser } from './importer.js';
import { screensOf } from './research.js';
import { ensureWorkDir, screensInHtml } from './status.js';
import { readConfig, loadEnv, readJson, levelRefs } from './context.js';
import { bankLevelShots } from './bank.js';
import { DEFAULT_MODELS, modelFor, costOf, pickProvider, missingKeyMessage, PROVIDERS } from './models.js';
import { createVersionDir, findVersion, captureVersions, viewportFor, generationOptions, formatUsd } from './compare.js';
import { critiqueProposal, belowBar, polishFeedback } from './critic.js';
import { iterate } from './iterate.js';

const slugKey = (by, i) => `${String(by || 'claude').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'claude'}-${i + 1}`;

/**
 * Enregistre un ou plusieurs rendus HTML déjà écrits (par Claude Code) comme une nouvelle version.
 * @returns {{id:string, dir:string, files:string[]}}
 */
export async function propose(dir, task, { files = [], screen, label, by = 'claude', reading, covers, capture = true, log = () => {} } = {}) {
  if (!String(task || '').trim()) throw new Error('Dis ce que l\'écran doit faire : getdesign propose "Accueil : …" --file accueil.html');
  if (!files.length) throw new Error('Donne au moins un fichier : --file rendu.html (répétable).');
  for (const f of files) if (!existsSync(resolve(f))) throw new Error(`Fichier introuvable : ${f}`);
  let read = null;
  if (reading) {
    try { read = JSON.parse(readFileSync(resolve(reading), 'utf8')); } catch (e) { throw new Error(`Lecture illisible (${reading}) : ${e.message}`); }
  }
  const { id, vdir } = createVersionDir(dir, label || screen || task);
  const keys = files.map((_, i) => slugKey(by, i));
  const meta = {
    task, ...(label ? { label } : {}), ...(screen ? { screen } : {}), createdAt: new Date().toISOString(), mode: 'craft',
    order: keys, labels: Object.fromEntries(keys.map((k, i) => [k, files.length > 1 ? `${by} ${i + 1}` : `${by}`])),
    models: Object.fromEntries(keys.map(k => [k, `${by} (atelier)`])), status: Object.fromEntries(keys.map(k => [k, 'done'])),
    readings: read ? Object.fromEntries(keys.map(k => [k, read])) : {}, sources: Object.fromEntries(keys.map((k, i) => [k, basename(files[i])])),
  };
  files.forEach((f, i) => copyFileSync(resolve(f), join(vdir, `${keys[i]}.html`)));
  // Les fichiers voisins chargés par le rendu (data/, images, sons…) voyagent avec lui.
  meta.neighbors = [...new Set(files.flatMap(f => copyNeighbors(f, vdir, { log })))];
  // Un brouillon dans /tmp disparaît avec la session : on en garde une copie dans design/work/.
  meta.sources = Object.fromEntries(keys.map((k, i) => [k, keepInWork(dir, files[i], log)]));
  // Écrans du parcours couverts (prototype complet) : explicites (--covers) ou lus dans le HTML (data-screen, id).
  const planned = screensOf(dir);
  const cov = covers === 'auto' || covers === undefined || covers === true
    ? [...new Set(files.flatMap(f => screensInHtml(readFileSync(resolve(f), 'utf8'), planned)))]
    : String(covers).split(',').map(x => x.trim()).filter(Boolean).map(x => planned.find(p => p.name.toLowerCase() === x.toLowerCase() || p.id === x)?.name || x);
  if (cov.length > 1 || (cov.length === 1 && cov[0] !== screen)) { meta.covers = cov; log(`✓ Écrans du parcours couverts : ${cov.join(', ')}`); }
  writeFileSync(join(vdir, 'prompt.md'), `# Demande\n\n${task}\n`);
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');
  log(`✓ Version ${id} : ${keys.map(k => `${k}.html`).join(', ')}`);
  if (capture) {
    const viewport = viewportFor(task, readConfig(dir));
    const m = readJson(join(vdir, 'meta.json'), meta);
    m.captures = { viewport };
    writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m, null, 2) + '\n');
    await captureVersions(dir, id, keys.map(k => `${k}.html`), viewport, log, { frames: true });
  }
  return { id, dir: vdir, files: keys.map(k => `${k}.html`) };
}

const inTmp = p => { const r = resolve(p); return [tmpdir(), '/tmp', '/private/tmp', '/private/var/folders'].some(t => r.startsWith(resolve(t) + '/')); };

/** Chemin source à retenir ; un fichier dans un dossier temporaire est d'abord copié dans design/work/. */
function keepInWork(dir, file, log) {
  const src = resolve(file);
  const root = resolve(dir, '..');
  if (src.startsWith(root + '/')) return `${relative(root, src)}`;
  if (!inTmp(src)) return relative(dir, src).startsWith('..') ? src : `design/${relative(dir, src)}`;
  const w = ensureWorkDir(dir);
  const dest = join(w, basename(src));
  copyFileSync(src, dest);
  copyNeighbors(src, w);
  log(`ℹ ${src} est dans un dossier temporaire : copie gardée dans design/work/${basename(src)} (travaille désormais là)`);
  return `design/work/${basename(src)}`;
}

/**
 * Contrôle d'un rendu enregistré : garde-fou (chargement), comportement d'app et, avec walk, le parcours joué.
 * Écrit meta.checks[clé] ; les captures des états vont dans versions/<id>/check-<clé>/.
 */
export async function checkVersionFile(dir, versionRef = 'latest', file, { walk = false, app = true, log = () => {} } = {}) {
  const id = findVersion(dir, versionRef);
  const vdir = join(dir, 'versions', id);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const f = fileOf(vdir, meta, file);
  const key = f.replace(/\.html$/, '');
  if (!findBrowser()) throw new Error('Aucun navigateur Chrome, Edge ou Chromium trouvé : impossible de contrôler le rendu (définis GETDESIGN_BROWSER).');
  const viewport = meta.captures?.viewport || viewportFor(meta.task || '', readConfig(dir));
  const shotsDir = join(vdir, `check-${key}`);
  const srv = await serveForCheck({ root: vdir, design: dir });
  let r;
  try { r = await checkUrl(`${srv.url}/${encodeURIComponent(f)}`, { viewport, app, walk, screens: screensOf(dir), shotsDir: walk ? shotsDir : undefined, signatures: readSignatures(dir), ux: walk ? readUx(dir) : null, log }); }
  finally { await srv.close(); }
  const m2 = readJson(join(vdir, 'meta.json'), meta);
  m2.checks = { ...(m2.checks || {}), [key]: { at: new Date().toISOString(), ok: r.ok, counts: checkCounts(r), problems: r.problems.slice(0, 40), ...(walk ? { states: r.states.map(s => ({ label: s.label, screen: s.screen || '', file: s.file ? `check-${key}/${s.file}` : null })), screensMissing: r.info.screensMissing || [] } : {}), ...(r.info.ux ? { ux: r.info.ux } : {}) } };
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m2, null, 2) + '\n');
  return { id, file: f, key, vdir, ...r };
}

const fileOf = (vdir, meta, file) => {
  if (file) {
    const f = file.endsWith('.html') ? file : `${file}.html`;
    if (!existsSync(join(vdir, f))) throw new Error(`Pas de « ${f} » dans cette version.`);
    return f;
  }
  const its = meta.iterations || [];
  if (its.length) return its.at(-1).file;
  if (meta.adopted) return meta.adopted;
  const first = (meta.order || Object.keys(meta.status || {})).find(k => meta.status?.[k] === 'done' && existsSync(join(vdir, `${k}.html`)));
  if (!first) throw new Error('Aucun rendu dans cette version.');
  return `${first}.html`;
};

/** Juge un rendu à côté des références de niveau. Écrit meta.critic[clé]. */
export async function critiqueFile(dir, versionRef = 'latest', file, { log = () => {}, bar: barIn, force = false, parcours = false, check = checkVersionFile } = {}) {
  loadEnv(dir);
  const config = readConfig(dir);
  const models = { ...DEFAULT_MODELS, ...(config.models || {}) };
  const provider = pickProvider(config, models);
  if (!provider) throw new Error(`${missingKeyMessage(config)}\nSans clé, Claude Code peut juger lui-même : getdesign critique --refs donne les images de référence.`);
  const id = findVersion(dir, versionRef);
  const vdir = join(dir, 'versions', id);
  const meta = readJson(join(vdir, 'meta.json'), {});
  const f = fileOf(vdir, meta, file);
  const key = f.replace(/\.html$/, '');
  // Garde-fou : on ne paie jamais une critique sur un écran cassé (erreur JS, 404, page vide, texte d'erreur).
  let states = [];
  if (findBrowser() || check !== checkVersionFile) {
    log(`→ Contrôle de ${f} avant la critique${parcours ? ' (parcours joué)' : ''}…`);
    const r = await check(dir, id, f, { walk: parcours, log });
    if (!r.ok && !force) {
      const e = new Error(`Critique refusée : ${f} ne se charge pas proprement.\n${formatCheck({ problems: r.blocking })}\nCorrige, puis relance (ou --force pour critiquer quand même).`);
      e.kind = 'preflight'; e.check = r;
      throw e;
    }
    const n = checkCounts(r);
    log(`${r.ok ? '✓' : '⚠'} Contrôle : ${n.bloquant} bloquant, ${n.erreur} erreur(s) d'app, ${n.avertissement} avertissement(s)${n.erreur ? ' (getdesign check pour le détail)' : ''}`);
    if (parcours) states = (r.states || []).slice(1).filter(s => s.file && existsSync(join(vdir, `check-${key}`, s.file))).slice(0, 8)
      .map(s => ({ mime: 'image/png', data: readFileSync(join(vdir, `check-${key}`, s.file)).toString('base64'), label: `État du parcours : ${s.label}` }));
  } else log('ℹ Pas de navigateur : contrôle avant critique impossible.');
  const pngPath = join(vdir, `${key}.png`);
  if (!existsSync(pngPath)) await captureVersions(dir, id, [f], meta.captures?.viewport || viewportFor(meta.task || '', config), log);
  const png = existsSync(pngPath) ? { mime: 'image/png', data: readFileSync(pngPath).toString('base64') } : null;
  const refs = levelRefs(dir, { bar: bankLevelShots({ viewport: ((meta.captures?.viewport || viewportFor(meta.task || '', config)).width || 1440) < 700 ? 'mobile' : 'desktop' }) });
  const concept = (() => { try { return readFileSync(join(dir, 'concept.md'), 'utf8'); } catch { return ''; } })();
  const root = (meta.iterations || []).find(i => i.file === f)?.root || key;
  const rules = (() => { try { return readFileSync(join(dir, 'rules.md'), 'utf8'); } catch { return ''; } })();
  const asked = (meta.critiqueLog || []).slice(-4).map(x => `${x.file} : ${x.correctif}`).filter(x => !x.endsWith(': '));
  const model = modelFor(provider, 'critic', models, config);
  let usd = 0;
  log(`→ Critique de ${f} par ${PROVIDERS[provider].label} (${model})${refs.length ? `, à côté de ${refs.length} référence(s) de niveau` : ', sans référence de niveau (moodboard vide)'}`);
  const c = await critiqueProposal(provider, {
    html: readFileSync(join(vdir, f), 'utf8'), png, reading: meta.readings?.[root] || meta.readings?.[key], task: meta.task || '', model, concept, rules, asked, ux: uxBrief(dir), uxRuns: (readJson(join(vdir, 'meta.json'), {}).checks?.[key]?.ux) || [],
    refs: refs.map(({ mime, data, label }) => ({ mime, data, label })), states,
    options: { ...generationOptions(config, provider, log), model, onUsage: u => { usd += costOf(model, u, { pricing: config.pricing }) || 0; } },
  });
  const bar = barIn || { banal: Number(config.generation?.criticThreshold) || 4, premium: Number(config.generation?.premiumMin) || 7, refs: Number(config.generation?.refsMin) || 7 };
  const m2 = readJson(join(vdir, 'meta.json'), meta);
  m2.critic = { ...(m2.critic || {}), [key]: {
    banal: c.banal, ...(c.premium !== undefined ? { premium: c.premium } : {}), ...(c.niveau_vs_refs !== undefined ? { niveauVsRefs: c.niveau_vs_refs, ecartRefs: c.ecart_avec_refs || [] } : {}),
    ...(c.plus_fort_que_prompt_froid === false ? { pasMieuxQueFroid: true } : {}), ...(c.sert_les_besoins === false ? { besoinsNonServis: true } : {}), ...((c.frictions || []).length ? { frictions: c.frictions } : {}), ...(c.moment_signature_visible === false ? { sansMomentSignature: true } : {}),
    sousLeSeuil: belowBar(c, bar), signes: c.signes || [], signals: c.signals || [], propre: c.ce_qui_est_propre || '', correctif: c.correctif || '', ...((c.domaines_faibles || []).length ? { domainesFaibles: c.domaines_faibles } : {}), cost: Math.round(usd * 10000) / 10000,
  } };
  // Historique des corrections : la passe suivante ne doit pas défaire ce que la précédente a demandé.
  m2.critiqueLog = [...(m2.critiqueLog || []), { file: f, at: new Date().toISOString(), correctif: c.correctif || '', niveau: c.niveau_vs_refs, ...((c.domaines_faibles || []).length ? { domaines: c.domaines_faibles } : {}) }];
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify(m2, null, 2) + '\n');
  log(`${belowBar(c, bar) ? '⚠' : '✓'} ${f} : banal ${c.banal}/10${c.premium !== undefined ? ` · premium ${c.premium}/10` : ''}${c.niveau_vs_refs !== undefined ? ` · face aux refs ${c.niveau_vs_refs}/10` : ''}${(c.domaines_faibles || []).length ? ` · à travailler : ${c.domaines_faibles.join(', ')} (design-savoir-faire)` : ''}${usd ? ` · ${formatUsd(usd)}` : ''}`);
  return { id, file: f, critique: c, below: belowBar(c, bar), usd };
}

/**
 * Passes de finition : critique (avec références) puis itération qui applique ses correctifs, jusqu'à N fois.
 * S'arrête dès qu'un rendu passe la barre. Chaque passe est une itération normale (v2, v3…) visible dans le Studio.
 */
export async function polish(dir, versionRef = 'latest', { file, passes = 2, log = () => {}, critique = critiqueFile, step = iterate, parcours = false } = {}) {
  const n = Math.max(1, Math.min(6, Number(passes) || 2));
  const id = findVersion(dir, versionRef);
  let current = file;
  const history = [];
  let usd = 0;
  for (let p = 1; p <= n; p++) {
    const r = await critique(dir, id, current, { log, parcours });
    usd += r.usd || 0;
    history.push({ pass: p, file: r.file, banal: r.critique.banal, premium: r.critique.premium, refs: r.critique.niveau_vs_refs, below: r.below });
    if (!r.below) { log(`✓ ${r.file} tient face aux références : on s'arrête là (passe ${p}/${n}).`); return { id, file: r.file, history, usd, done: true }; }
    log(`↻ Passe ${p}/${n} : ${r.file} pas encore au niveau, nouvelle itération sur ses correctifs`);
    const it = await step(dir, id, { from: r.file, feedback: polishFeedback(r.critique), log });
    current = it.file;
    const meta = readJson(join(dir, 'versions', id, 'meta.json'), {});
    usd += meta.iterations?.find(i => i.file === it.file)?.cost || 0;
  }
  const last = await critique(dir, id, current, { log, parcours });
  usd += last.usd || 0;
  history.push({ pass: n + 1, file: last.file, banal: last.critique.banal, premium: last.critique.premium, refs: last.critique.niveau_vs_refs, below: last.below });
  log(`${last.below ? '⚠' : '✓'} Après ${n} passe(s) : ${last.file}${usd ? ` · ${formatUsd(usd)} au total` : ''}`);
  return { id, file: last.file, history, usd, done: !last.below };
}
