// Registre des projets du Studio : un seul Studio, plusieurs apps, chacune dans son espace.
//
//   ~/.getdesign/projects.json  →  { projects: [{ id, name, root, design, addedAt, openedAt }] }
//
// Le registre ne contient que des chemins : tout le travail d'un projet (moodboard, tokens, versions,
// comparaisons, goût appris, direction, composants, banc d'essai) reste dans SON dossier design/.
// Rien n'est copié ni déplacé : un dossier design/ existant (ex : ~/quranpwa/design) est simplement
// enregistré la première fois qu'on lance le Studio depuis l'app, ou ajouté depuis le Studio.
// Seule la bibliothèque de références (~/.getdesign/library) est partagée entre projets.
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, realpathSync, statSync, readdirSync } from 'node:fs';
import { join, dirname, basename, resolve } from 'node:path';
import { homedir } from 'node:os';
import { readJson } from './context.js';

export const getdesignHome = () => process.env.GETDESIGN_HOME || join(homedir(), '.getdesign');
export const registryPath = () => join(getdesignHome(), 'projects.json');

const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projet';
const real = p => { try { return realpathSync(p); } catch { return resolve(p); } };

/** ~ et chemins relatifs → chemin absolu. */
export function expandPath(p, cwd = process.cwd()) {
  const s = String(p || '').trim();
  if (!s) return '';
  if (s === '~') return homedir();
  if (s.startsWith('~/')) return join(homedir(), s.slice(2));
  return resolve(cwd, s);
}

/** Dossier design d'un chemin : le dossier design lui-même, ou <app>/design. null sinon. */
export function designDirOf(p) {
  const abs = expandPath(p);
  if (!abs || !existsSync(abs)) return null;
  if (existsSync(join(abs, 'tokens.json')) && existsSync(join(abs, 'rules.md'))) return real(abs);
  if (existsSync(join(abs, 'design', 'tokens.json'))) return real(join(abs, 'design'));
  return null;
}

export function readRegistry() {
  const r = readJson(registryPath(), null);
  return { projects: Array.isArray(r?.projects) ? r.projects.filter(p => p && p.id && p.design) : [] };
}

/** Écriture atomique (fichier temporaire + rename) : deux Studios ou deux commandes ne corrompent pas le registre. */
function writeRegistry(reg) {
  mkdirSync(getdesignHome(), { recursive: true });
  const tmp = registryPath() + `.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n');
  renameSync(tmp, registryPath());
}

/** Nom affiché par défaut : nom dans design.config.json (sauf le modèle « Mon app »), package.json, sinon dossier. */
export function defaultName(design) {
  const cfg = readJson(join(design, 'design.config.json'), {});
  if (cfg.name && cfg.name !== 'Mon app') return String(cfg.name);
  const root = dirname(design);
  const pkg = readJson(join(root, 'package.json'), {});
  if (pkg.name && typeof pkg.name === 'string') return pkg.name.replace(/^@[^/]+\//, '');
  return basename(root) || 'Projet';
}

const withState = p => ({ ...p, missing: !existsSync(join(p.design, 'tokens.json')) });

export function listProjects() {
  return readRegistry().projects.map(withState).sort((a, b) => String(b.openedAt || '').localeCompare(String(a.openedAt || '')));
}

export function findProject(idOrPath) {
  if (!idOrPath) return null;
  const { projects } = readRegistry();
  const byId = projects.find(p => p.id === idOrPath);
  if (byId) return withState(byId);
  const d = designDirOf(idOrPath);
  const byPath = d && projects.find(p => p.design === d);
  return byPath ? withState(byPath) : null;
}

/**
 * Enregistre un dossier (app ou design/). Déjà connu → renvoie l'entrée existante (mise à jour de openedAt).
 * @returns {{project, created: boolean}}
 */
export function registerProject(path, { name, touch = true } = {}) {
  const design = designDirOf(path);
  if (!design) throw Object.assign(new Error(`Pas de dossier design/ dans ${expandPath(path)}. Lance d'abord : getdesign init ${path}`), { kind: 'no-design' });
  const reg = readRegistry();
  const now = new Date().toISOString();
  const existing = reg.projects.find(p => p.design === design);
  if (existing) {
    if (touch) existing.openedAt = now;
    if (name?.trim()) existing.name = name.trim();
    writeRegistry(reg);
    return { project: withState(existing), created: false };
  }
  const label = name?.trim() || defaultName(design);
  const base = slug(label);
  let id = base;
  for (let i = 2; reg.projects.some(p => p.id === id); i++) id = `${base}-${i}`;
  const project = { id, name: label, root: dirname(design), design, addedAt: now, openedAt: now };
  reg.projects.push(project);
  writeRegistry(reg);
  return { project: withState(project), created: true };
}

export function renameProject(id, name) {
  if (!String(name || '').trim()) throw new Error('Nom vide');
  const reg = readRegistry();
  const p = reg.projects.find(x => x.id === id);
  if (!p) throw new Error(`Projet inconnu : ${id}`);
  p.name = String(name).trim().slice(0, 80);
  writeRegistry(reg);
  return withState(p);
}

/** Retire un projet du Studio. Ne supprime AUCUN fichier : son dossier design/ reste intact. */
export function forgetProject(id) {
  const reg = readRegistry();
  const before = reg.projects.length;
  reg.projects = reg.projects.filter(p => p.id !== id);
  if (reg.projects.length === before) throw new Error(`Projet inconnu : ${id}`);
  writeRegistry(reg);
}

export function touchProject(id) {
  const reg = readRegistry();
  const p = reg.projects.find(x => x.id === id);
  if (p) { p.openedAt = new Date().toISOString(); writeRegistry(reg); }
}

/** Sous-dossiers d'un dossier, pour aider à choisir l'app à ajouter (ceux qui ont design/ sont signalés). */
export function browse(path) {
  const abs = expandPath(path || '~');
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error(`Dossier introuvable : ${abs}`);
  const dirs = [];
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = join(abs, e.name);
    dirs.push({ name: e.name, path: p, hasDesign: !!designDirOf(p) });
  }
  // Trier avant de couper : dans un dossier très peuplé, les apps qui ont design/ restent visibles.
  dirs.sort((a, b) => Number(b.hasDesign) - Number(a.hasDesign) || a.name.localeCompare(b.name));
  return { path: abs, parent: dirname(abs) !== abs ? dirname(abs) : null, hasDesign: !!designDirOf(abs), dirs: dirs.slice(0, 300) };
}
