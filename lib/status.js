// Reprendre une session sans enquête : où en est le design de ce projet ?
//
//   - design/work/ : le dossier de travail géré par getdesign (brouillons, lecture.json, prototypes, données
//     voisines, captures de contrôle). Jamais /tmp : une autre session doit pouvoir reprendre le fichier.
//   - design/work/status.json : la note laissée par la dernière session (`getdesign status --note "…"`).
//   - projectStatus() reconstitue le reste depuis les versions : dernière étape (proposition, itération,
//     critique, contrôle), fichier en cours, notes du critique, problèmes du contrôle, ce qu'il reste à faire.
import { activeArchetype } from './archetype.js';
import { checkSignatures } from './signature.js';
import { checkUx, lastRun } from './ux.js';
import { readJournal } from './finition.js';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { listVersions, readJson, readConfig } from './context.js';
import { projectSummary } from './project.js';
import { screensOf } from './research.js';

export const workDir = dir => join(dir, 'work');

export function ensureWorkDir(dir) {
  const w = workDir(dir);
  mkdirSync(w, { recursive: true });
  const readme = join(w, 'README.md');
  if (!existsSync(readme)) writeFileSync(readme, '# Dossier de travail getdesign\n\nBrouillons, lecture.json, prototypes et leurs fichiers voisins (data/, images…), captures de contrôle (check/).\nTout ce qu\'une session écrit en cours de route va ici, jamais dans /tmp : la session suivante doit pouvoir reprendre.\n`getdesign status` dit où on en est ; `getdesign status --note "…"` laisse une note à la session suivante.\n');
  return w;
}

export function writeNote(dir, note) {
  ensureWorkDir(dir);
  const p = join(workDir(dir), 'status.json');
  const cur = readJson(p, { notes: [] });
  const entry = { note: String(note).trim(), at: new Date().toISOString() };
  cur.notes = [...(cur.notes || []), entry].slice(-20);
  writeFileSync(p, JSON.stringify(cur, null, 2) + '\n');
  return entry;
}

/** Fichier en cours d'une version : dernière itération, sinon le choix final, sinon la première proposition. */
export function currentFile(v) {
  const its = v.iterations || [];
  if (its.length) return its.at(-1).file;
  if (v.adopted) return v.adopted;
  const k = (v.order || Object.keys(v.status || {})).find(x => v.status?.[x] === 'done' && (v.files || []).includes(`${x}.html`));
  return k ? `${k}.html` : (v.files || [])[0] || null;
}

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Écrans du parcours qu'un prototype contient (data-screen, id="…", id="screen-…"). */
export function screensInHtml(html = '', screens = []) {
  const ids = new Set([...String(html).matchAll(/\b(?:data-screen|data-view|data-page|id)\s*=\s*["']([^"']+)["']/gi)].map(m => norm(m[1]).replace(/^(screen|ecran|view|page)-/, '')));
  return screens.filter(s => [norm(s.id).replace(/^(screen|ecran|view|page)-/, ''), norm(s.name)].filter(Boolean).some(k => ids.has(k))).map(s => s.name);
}

const ago = iso => {
  const ms = Date.now() - new Date(iso).getTime();
  if (!(ms >= 0)) return '';
  const m = Math.round(ms / 60000);
  return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 48 * 60 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`;
};

function recentWork(dir, max = 6) {
  const w = workDir(dir);
  if (!existsSync(w)) return [];
  const out = [];
  const walk = (d, depth) => {
    for (const n of readdirSync(d)) {
      if (n.startsWith('.') || n === 'README.md' || n === 'status.json') continue;
      const p = join(d, n);
      const s = statSync(p);
      if (s.isDirectory()) { if (depth < 2) walk(p, depth + 1); }
      else out.push({ path: relative(dir, p), at: s.mtime.toISOString() });
    }
  };
  walk(w, 0);
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, max);
}

/** Tout ce qu'une session doit savoir pour reprendre. */
export function projectStatus(dir) {
  const versions = listVersions(dir);
  const events = [];
  for (const v of versions) {
    events.push({ at: v.createdAt || '', kind: v.mode === 'craft' ? 'proposition' : 'comparaison', version: v.id, file: currentFile({ ...v, iterations: [] }), text: v.task || '' });
    for (const i of v.iterations || []) events.push({ at: i.at || '', kind: 'itération', version: v.id, file: i.file, text: i.feedback || '' });
    for (const c of v.critiqueLog || []) {
      const k = c.file?.replace(/\.html$/, '');
      const cr = v.critic?.[k] || {};
      events.push({ at: c.at || '', kind: 'critique', version: v.id, file: c.file, text: `${c.niveau !== undefined ? `face aux refs ${c.niveau}/10` : ''}${cr.banal !== undefined ? `${c.niveau !== undefined ? ', ' : ''}banal ${cr.banal}/10` : ''}${cr.premium !== undefined ? `, premium ${cr.premium}/10` : ''}` });
    }
    for (const [k, c] of Object.entries(v.checks || {})) events.push({ at: c.at || '', kind: 'contrôle', version: v.id, file: `${k}.html`, text: `${c.counts?.bloquant || 0} bloquant, ${c.counts?.erreur || 0} erreur(s)` });
  }
  events.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const last = events.at(-1) || null;
  const latest = last ? versions.find(v => v.id === last.version) : versions[0];
  const file = latest ? currentFile(latest) : null;
  const key = file?.replace(/\.html$/, '');
  const critic = latest?.critic?.[key] || null;
  const check = latest?.checks?.[key] || null;
  const notes = readJson(join(workDir(dir), 'status.json'), { notes: [] }).notes || [];
  const summary = projectSummary(dir);
  const todo = [];
  if (check && (check.counts?.bloquant || check.counts?.erreur)) todo.push(`Corriger les ${check.counts.bloquant + check.counts.erreur} problème(s) du contrôle de ${file} (getdesign check ${latest.id})`);
  if (critic?.sousLeSeuil) todo.push(`Finition de ${file} : pas encore au niveau (${critic.correctif ? critic.correctif.slice(0, 160) : 'voir la critique'})`);
  if (latest && file && !check) todo.push(`Contrôler ${file} avant toute critique : getdesign check ${latest.id}`);
  // Archétype, moments signature, passe de finition (noyau de méthode).
  const arch = activeArchetype(dir);
  const sig = checkSignatures(dir);
  const fin = readJournal(dir);
  const ux = checkUx(dir), uxRun = lastRun(dir);
  if (!ux.ok) todo.unshift(`Travail UX à poser avant de dessiner (/design-ux) : ${ux.problems[0]}${ux.problems.length > 1 ? ` (+${ux.problems.length - 1})` : ''}`);
  else if (latest && file && !uxRun) todo.push(`Jouer les flux UX sur ${file} : getdesign ux jouer ${latest.id}`);
  else if (uxRun?.runs?.some(r => !r.ok)) todo.push(`Flux UX en échec sur ${uxRun.file} : ${uxRun.runs.filter(r => !r.ok).map(r => r.nom).join(', ')} (getdesign ux jouer)`);
  if (sig.problems.length) todo.push(`Spec des moments signature incomplète : getdesign signature check (${sig.problems.length} problème(s))`);
  if (latest && file && critic && !(latest.finition || {})[file]) todo.push(`Passe de finition prouvée sur ${file} : getdesign finition start design/versions/${latest.id}/${file}`);
  todo.push(...summary.todo);
  const tmpSources = latest ? Object.values(latest.sources || {}).filter(s => /^\/tmp\/|\/private\/var\/folders\//.test(String(s))) : [];
  return {
    name: readConfig(dir).name || summary.name,
    last, latest: latest ? { id: latest.id, task: latest.task, screen: latest.screen || '', covers: latest.covers || [] } : null,
    file: latest && file ? relative(dir, join(dir, 'versions', latest.id, file)) : null,
    source: latest?.sources?.[key] || '', critic, check, note: notes.at(-1) || null,
    screens: summary.screens.map(s => ({ screen: s.screen, status: s.status })),
    work: recentWork(dir), todo, tmpSources, steps: events.length,
    ux: { ok: ux.ok, jobs: ux.ux.jobs.length, flux: ux.ux.flux.length, contextes: ux.ux.contextes.length, dernier: uxRun ? { file: uxRun.file, at: uxRun.at, runs: uxRun.runs.map(r => ({ nom: r.nom, ok: r.ok, gestes: r.gestes, budget: r.budget })) } : null },
    archetype: arch ? { id: arch.id, name: arch.name } : null, signatures: sig.signatures.map(x => x.id),
    finition: fin ? { file: relative(dir, fin.file), coupes: fin.coupes.length, valide: !!fin.valide } : null,
  };
}

export function formatStatus(s) {
  const L = [];
  L.push(`${s.name}`);
  if (!s.last) L.push('Aucune version encore : commence par /design-v1 (ou /design-brief, /design-concept).');
  else L.push(`Dernière étape : ${s.last.kind} de ${s.last.file || '?'} dans ${s.last.version}${s.last.text ? ` (${s.last.text.slice(0, 120)})` : ''}${s.last.at ? ` · ${ago(s.last.at)}` : ''}`);
  if (s.ux) L.push(`UX : ${s.ux.ok ? '✓' : '✖ incomplet'} · ${s.ux.jobs} job(s), ${s.ux.contextes} contexte(s), ${s.ux.flux} flux${s.ux.dernier ? ` · joués sur ${s.ux.dernier.file} : ${s.ux.dernier.runs.map(r => `${r.ok ? '✓' : '✖'} ${r.nom} ${r.gestes}/${r.budget}`).join(', ')}` : ''}`);
  L.push(`Archétype : ${s.archetype ? `${s.archetype.name} (${s.archetype.id})` : 'aucun'}${s.signatures?.length ? ` · moments signature : ${s.signatures.join(', ')}` : ''}`);
  if (s.finition) L.push(`Passe de finition : ${s.finition.file} · ${s.finition.coupes} coupe(s) · ${s.finition.valide ? 'validée' : 'pas encore validée (getdesign finition valider)'}`);
  if (s.file) L.push(`Fichier en cours : design/${s.file}${s.source ? ` (écrit depuis ${s.source})` : ''}`);
  if (s.critic) L.push(`Critique : ${s.critic.niveauVsRefs !== undefined ? `face aux refs ${s.critic.niveauVsRefs}/10 · ` : ''}banal ${s.critic.banal}/10${s.critic.premium !== undefined ? ` · premium ${s.critic.premium}/10` : ''}${s.critic.sousLeSeuil ? ' · pas encore au niveau' : ' · au niveau'}`);
  if (s.check) L.push(`Contrôle : ${s.check.counts?.bloquant || 0} bloquant, ${s.check.counts?.erreur || 0} erreur(s), ${s.check.counts?.avertissement || 0} avertissement(s)${s.check.at ? ` · ${ago(s.check.at)}` : ''}`);
  if (s.note) L.push(`Note de la dernière session (${ago(s.note.at)}) : ${s.note.note}`);
  if (s.screens.length) L.push(`Écrans : ${s.screens.map(x => `${x.screen} (${x.status})`).join(' · ')}`);
  if (s.work.length) L.push(`Fichiers de travail récents :\n${s.work.map(w => `  - design/${w.path} · ${ago(w.at)}`).join('\n')}`);
  if (s.tmpSources.length) L.push(`⚠ Fichier source dans un dossier temporaire (${s.tmpSources.join(', ')}) : la copie de la version fait foi ; travaille désormais dans design/work/.`);
  if (s.todo.length) L.push(`Reste :\n${s.todo.slice(0, 8).map(t => `  - ${t}`).join('\n')}`);
  return L.join('\n');
}
