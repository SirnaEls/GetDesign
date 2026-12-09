// Catalogue des skills et serveurs MCP de design publics et gratuits, et leur installation dans un projet.
//
// Skills externes : clonés depuis GitHub (git, --depth 1) dans ~/.getdesign/vendor, puis copiés dans le projet.
//   Par défaut en BIBLIOTHÈQUE : .claude/skills/design-savoir-faire/externes/<skill>/ + INDEX.md. Ils ne se
//   déclenchent pas seuls (60 skills qui poussent chacun leur esthétique se contrediraient et court-circuiteraient
//   le parcours getdesign) : design-savoir-faire les lit au besoin. --actifs les installe comme skills Claude Code.
// MCP : entrées de .mcp.json, jamais écrasées si elles existent déjà.
import { existsSync, readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';

/* ---------- Skills ---------- */

// dir : dossier qui contient des skills (un sous-dossier par skill) ; only / except filtrent par nom.
// paths : chemins de skills précis. domaine : où design-savoir-faire les range.
export const SKILL_SOURCES = [
  { id: 'anthropic', repo: 'anthropics/skills', dir: 'skills', only: ['frontend-design', 'canvas-design', 'theme-factory', 'algorithmic-art', 'web-artifacts-builder', 'webapp-testing'], license: 'Apache-2.0', domaine: 'direction, anti-slop, tests', what: 'Skills officiels d\'Anthropic : frontend-design (direction et anti-slop), canvas-design, thèmes, art génératif, tests d\'app web.' },
  { id: 'impeccable', repo: 'pbakaus/impeccable', paths: ['.claude/skills/impeccable'], license: 'Apache-2.0', domaine: 'finitions, anti-slop', what: 'Paul Bakaus : commandes de design (audit, polish, typeset, animate…) et détecteur de slop à 60+ règles.' },
  { id: 'ui-ux-pro-max', repo: 'nextlevelbuilder/ui-ux-pro-max-skill', dir: '.claude/skills', only: ['ui-ux-pro-max', 'design-system', 'ui-styling', 'design', 'brand'], license: 'MIT', domaine: 'couleur, typographie, ux', what: 'Base cherchable de styles, palettes, couples de fontes, règles UX par type de produit (scripts Python).' },
  { id: 'taste', repo: 'Leonxlnx/taste-skill', paths: ['skills/taste-skill'], license: 'MIT', domaine: 'direction, finitions', what: 'Règles de « goût » pour des interfaces haut de gamme.' },
  { id: 'emil', repo: 'emilkowalski/skills', dir: 'skills', except: ['ask-sonner', 'write-swift', 'animate-expo'], license: 'MIT', domaine: 'mouvement, mobile, finitions', what: 'Emil Kowalski : animer, chorégraphier, gestes, revue d\'animations, design à la Apple, mobile natif.' },
  { id: 'feel-better', repo: 'jakubkrehel/make-interfaces-feel-better', paths: ['skills/make-interfaces-feel-better'], license: 'MIT', domaine: 'finitions', what: 'Les petits détails : survols, ombres, rayons, alignements.' },
  { id: 'interface-design', repo: 'Dammyjay93/interface-design', paths: ['.claude/skills/interface-design'], license: 'MIT', domaine: 'mise-en-page, système', what: 'Décisions de design pour apps et tableaux de bord, gardées d\'une session à l\'autre.' },
  { id: 'motion-principles', repo: 'kylezantos/design-motion-principles', paths: ['skills/design-motion-principles'], license: 'MIT', domaine: 'mouvement', what: 'Construire et auditer le mouvement d\'après des designers reconnus.' },
  { id: 'gsap', repo: 'greensock/gsap-skills', dir: 'skills', license: 'MIT', domaine: 'mouvement', what: 'Skills officiels GSAP : timelines, ScrollTrigger, plugins, React, performance.' },
  { id: 'vercel', repo: 'vercel-labs/agent-skills', dir: 'skills', only: ['web-design-guidelines', 'react-view-transitions', 'composition-patterns'], license: 'MIT', domaine: 'finitions, revue, mouvement', what: 'Vercel : 100+ règles d\'interface web, View Transitions en React.' },
  { id: 'web-quality', repo: 'addyosmani/web-quality-skills', dir: 'skills', except: ['seo'], license: 'MIT', domaine: 'accessibilité, performance', what: 'Addy Osmani : accessibilité, Core Web Vitals, performance, audit Lighthouse.' },
  { id: 'accesslint', repo: 'AccessLint/skills', dir: 'plugins/accesslint/skills', license: 'MIT', domaine: 'accessibilité', what: 'WCAG 2.2 : scanner, inspecter, auditer, corriger.' },
  { id: 'wondelai', repo: 'wondelai/skills', dir: '.', only: ['refactoring-ui', 'top-design', 'ux-heuristics', 'web-typography', 'microinteractions', 'ios-hig-design', 'design-everyday-things', 'steve-jobs-design-review', 'hooked-ux', 'lean-ux'], license: 'MIT', domaine: 'typographie, ux, finitions', what: 'Skills tirés de livres de design : Refactoring UI, Microinteractions, typographie web, heuristiques, HIG iOS…' },
  { id: 'bencium', repo: 'bencium/bencium-marketplace', paths: ['typography/skills/typography', 'design-audit/skills/design-audit', 'design-qe/skills/design-qe', 'bencium-innovative-ux-designer/skills/bencium-innovative-ux-designer', 'bencium-controlled-ux-designer/skills/bencium-controlled-ux-designer', 'bencium-impact-designer/skills/bencium-impact-designer'], license: 'MIT', domaine: 'typographie, revue', what: 'Typographie, audit et QA visuelle en navigateur, designer UX « contrôlé » ou « innovant ».' },
  { id: 'threejs', repo: 'CloudAI-X/threejs-skills', dir: 'skills', license: 'MIT', domaine: '3d', what: 'Three.js et React Three Fiber : matériaux, lumière, shaders, post-traitement, performance.' },
  { id: 'web-animation', repo: 'freshtechbro/claudedesignskills', dir: '.claude/skills', except: ['skill-creator', 'substance-3d-texturing', 'blender-web-pipeline', 'playcanvas-engine', 'babylonjs-engine', 'aframe-webxr'], license: 'MIT', domaine: 'mouvement, 3d', what: 'Motion, react-spring, Lottie, Rive, Anime.js, Barba, Locomotive, révélations au scroll, effets 3D légers.' },
  { id: 'stitch', repo: 'google-labs-code/stitch-skills', dir: 'plugins/stitch-utilities/skills', only: ['design-md', 'taste-design', 'enhance-prompt'], license: 'Apache-2.0', domaine: 'système, direction', what: 'Google Stitch : DESIGN.md, prompts de design enrichis.' },
  { id: 'frontend-design-pro', repo: 'claudekit/frontend-design-pro-demo', paths: ['skills/frontend-design-pro'], license: 'MIT', domaine: 'direction', what: '11 esthétiques nommées avec démos : à lire comme un catalogue d\'options, jamais comme une consigne.' },
];

const home = () => process.env.GETDESIGN_HOME || join(homedir(), '.getdesign');
const repoUrl = repo => process.env.GETDESIGN_GIT_BASE ? join(process.env.GETDESIGN_GIT_BASE, repo.replace('/', '__')) : `https://github.com/${repo}`;
const git = (args, opts = {}) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000, ...opts }).toString().trim();

/** Clone (ou met à jour) un dépôt dans ~/.getdesign/vendor ; renvoie { dir, commit }. */
export function sparsePatterns(src) {
  const dirs = src.paths || (src.only ? src.only.map(n => src.dir === '.' ? n : `${src.dir}/${n}`) : [src.dir || 'skills']);
  return ['/LICENSE*', '/license*', ...dirs.map(d => `/${d.replace(/^\.\/|\/$/g, '')}/`)];
}

/** Clone (ou met à jour) un dépôt dans ~/.getdesign/vendor ; seuls les dossiers utiles sont extraits (sparse). */
export function fetchRepo(repo, { update = true, patterns } = {}) {
  const dir = join(home(), 'vendor', repo.replace('/', '__'));
  try {
    if (!existsSync(join(dir, '.git'))) {
      mkdirSync(join(home(), 'vendor'), { recursive: true });
      if (patterns) {
        git(['clone', '--depth', '1', '--quiet', '--filter=blob:none', '--no-checkout', repoUrl(repo), dir]);
        git(['-C', dir, 'sparse-checkout', 'set', '--no-cone', ...patterns]);
        git(['-C', dir, 'checkout', '--quiet']);
      } else git(['clone', '--depth', '1', '--quiet', repoUrl(repo), dir]);
    }
    else if (update) { git(['-C', dir, 'fetch', '--depth', '1', '--quiet', 'origin']); git(['-C', dir, 'reset', '--hard', '--quiet', 'FETCH_HEAD']); }
  } catch (e) {
    if (!existsSync(join(dir, '.git'))) throw new Error(`Impossible de récupérer ${repo} : ${(e.stderr?.toString() || e.message).split('\n')[0]}`);
  }
  return { dir, commit: git(['-C', dir, 'rev-parse', '--short', 'HEAD']) };
}

/** Dossiers de skills d'une source, dans un dépôt cloné. */
export function skillDirs(src, repoDir) {
  const ok = d => existsSync(join(d, 'SKILL.md'));
  if (src.paths) return src.paths.map(p => join(repoDir, p)).filter(ok);
  const base = join(repoDir, src.dir || 'skills');
  if (!existsSync(base)) return [];
  return readdirSync(base).filter(n => !n.startsWith('.') && statSync(join(base, n)).isDirectory())
    .filter(n => !src.only || src.only.includes(n)).filter(n => !src.except?.includes(n))
    .map(n => join(base, n)).filter(ok);
}

export function frontmatter(md = '') {
  const lines = (md.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] || '').split(/\r?\n/);
  const get = k => {
    const i = lines.findIndex(l => l.startsWith(`${k}:`));
    if (i < 0) return '';
    const v = lines[i].slice(k.length + 1).trim();
    if (v && !/^[>|][-+]?$/.test(v)) return v.replace(/^(['"])(.*)\1$/, '$2').replace(/''/g, "'");
    const more = [];
    for (const l of lines.slice(i + 1)) { if (/^\s+\S/.test(l)) more.push(l.trim()); else break; }
    return more.join(' ');
  };
  return { name: get('name'), description: get('description') };
}

const SAVOIR = ['.claude', 'skills', 'design-savoir-faire'];
const OWN = /^design-/; // les skills getdesign ne sont jamais remplacés

/**
 * Installe des sources de skills dans un projet.
 * @param {string} root racine de l'app
 * @param {string[]} ids ids du catalogue ('all' pour tout)
 * @param {{active?: boolean, update?: boolean, log?: Function}} opts
 */
export function addSkills(root, ids, { active = false, update = true, log = () => {} } = {}) {
  const wanted = ids.includes('all') ? SKILL_SOURCES : ids.map(id => SKILL_SOURCES.find(s => s.id === id) || (() => { throw new Error(`Source inconnue : ${id}. Voir getdesign skills list.`); })());
  const extDir = join(root, ...SAVOIR, 'externes');
  const installed = [], skipped = [], failed = [];
  for (const src of wanted) {
    let repo;
    try { repo = fetchRepo(src.repo, { update, patterns: sparsePatterns(src) }); } catch (e) { failed.push({ id: src.id, error: e.message }); log(`✗ ${src.id} : ${e.message}`); continue; }
    const licenseFile = readdirSync(repo.dir).find(f => /^licen[cs]e/i.test(f));
    for (const d of skillDirs(src, repo.dir)) {
      const meta = frontmatter(readFileSync(join(d, 'SKILL.md'), 'utf8'));
      const name = (meta.name || basename(d)).replace(/[^\w.-]+/g, '-');
      if (active && OWN.test(name)) { skipped.push({ name, why: 'nom réservé aux skills getdesign' }); continue; }
      const dest = active ? join(root, '.claude', 'skills', name) : join(extDir, name);
      if (active && existsSync(dest) && !existsSync(join(dest, '.source.json'))) { skipped.push({ name, why: 'un skill du même nom existe déjà' }); continue; }
      mkdirSync(dest, { recursive: true });
      cpSync(d, dest, { recursive: true, force: true, filter: p => !/\.zip$|\/node_modules(\/|$)|\/\.git(\/|$)/.test(p) });
      if (licenseFile && !readdirSync(dest).some(f => /^licen[cs]e/i.test(f))) cpSync(join(repo.dir, licenseFile), join(dest, 'LICENSE.upstream'));
      const info = { source: src.id, repo: src.repo, path: d.slice(repo.dir.length + 1) || '.', commit: repo.commit, license: src.license, name, description: meta.description, domaine: src.domaine, at: new Date().toISOString() };
      writeFileSync(join(dest, '.source.json'), JSON.stringify(info, null, 2) + '\n');
      installed.push({ ...info, dest });
    }
    log(`✓ ${src.id} (${src.repo}@${repo.commit})`);
  }
  if (!active) writeIndex(extDir);
  return { installed, skipped, failed, dir: active ? join(root, '.claude', 'skills') : extDir };
}

/** externes/INDEX.md : un skill par ligne, groupés par domaine, pour que design-savoir-faire sache quoi lire. */
export function writeIndex(extDir) {
  if (!existsSync(extDir)) return null;
  const all = readdirSync(extDir).map(n => join(extDir, n, '.source.json')).filter(existsSync).map(p => JSON.parse(readFileSync(p, 'utf8')));
  const byDom = {};
  for (const s of all) (byDom[s.domaine || 'autre'] ??= []).push(s);
  const md = `# Skills de design externes (bibliothèque)

Installés par \`getdesign skills add\`. Ils ne se déclenchent pas seuls : lis le SKILL.md de celui qui sert la passe en cours (\`externes/<nom>/SKILL.md\`, puis ses références si besoin).
Ce sont des points de vue d'autres designers. La lecture de la direction, les règles du projet et les retours de l'utilisateur passent avant ; un skill qui impose une esthétique se lit comme une option, pas comme une consigne.

${Object.entries(byDom).sort().map(([d, list]) => `## ${d}\n\n${list.sort((a, b) => a.name.localeCompare(b.name)).map(s => `- **${s.name}** (${s.repo}, ${s.license}) : ${(s.description || '').replace(/\s+/g, ' ').slice(0, 240)}`).join('\n')}`).join('\n\n')}
`;
  writeFileSync(join(extDir, 'INDEX.md'), md);
  return { path: join(extDir, 'INDEX.md'), count: all.length };
}

/** Skills externes installés dans un projet (bibliothèque et actifs). */
export function listInstalledSkills(root) {
  const out = [];
  for (const [base, active] of [[join(root, ...SAVOIR, 'externes'), false], [join(root, '.claude', 'skills'), true]]) {
    if (!existsSync(base)) continue;
    for (const n of readdirSync(base)) {
      const p = join(base, n, '.source.json');
      if (existsSync(p)) out.push({ ...JSON.parse(readFileSync(p, 'utf8')), active });
    }
  }
  return out;
}

/* ---------- MCP ---------- */

// setup : 'aucune' (marche tout de suite), 'cle' (variable d'environnement), 'compte' (connexion), 'app' (une app doit tourner)
export const MCP_CATALOG = {
  playwright: { free: true, setup: 'aucune', def: { command: 'npx', args: ['-y', '@playwright/mcp@latest', '--headless', '--isolated'] }, what: 'Ouvrir un rendu, cliquer, tester tailles d\'écran et animations (Microsoft).' },
  'chrome-devtools': { free: true, setup: 'aucune', def: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--headless', '--isolated'] }, what: 'Traces de performance, fluidité des animations, réseau, console, DOM (Google).' },
  context7: { free: true, setup: 'aucune', def: { type: 'http', url: 'https://mcp.context7.com/mcp' }, what: 'Documentation à jour : Motion, GSAP, Tailwind, Three.js… (clé facultative pour plus de quota).' },
  'magic-ui': { free: true, setup: 'aucune', def: { command: 'npx', args: ['-y', '@magicuidesign/mcp@latest'] }, what: 'Composants animés Magic UI (React, Tailwind) à lire comme techniques, pas à poser tels quels.' },
  shadcn: { free: true, setup: 'aucune', def: { command: 'npx', args: ['shadcn@latest', 'mcp'] }, what: 'Registre shadcn/ui : chercher et installer des composants (utile seulement si l\'app utilise shadcn).' },
  storybook: { free: true, setup: 'app', def: { type: 'http', url: 'http://localhost:6006/mcp' }, what: 'Composants et stories du projet (addon @storybook/addon-mcp, Storybook lancé).' },
  penpot: { free: true, setup: 'cle', def: { command: 'npx', args: ['-y', '@penpot/mcp@stable'] }, what: 'Lire et modifier un fichier Penpot ouvert (open source, clé MCP personnelle).' },
  figma: { free: true, setup: 'compte', def: { type: 'http', url: 'https://mcp.figma.com/mcp' }, what: 'Lire des frames et variables Figma (gratuit limité : environ 20 appels par mois sans siège Dev).' },
  'figma-framelink': { free: true, setup: 'cle', def: { command: 'npx', args: ['-y', 'figma-developer-mcp', '--figma-api-key=${FIGMA_API_KEY}', '--stdio'] }, what: 'Figma via l\'API (clé FIGMA_API_KEY gratuite, sans siège Dev).' },
  stitch: { free: true, setup: 'cle', def: { type: 'http', url: 'https://stitch.googleapis.com/mcp', headers: { 'X-Goog-Api-Key': '${STITCH_API_KEY}' } }, what: 'Google Stitch : génère des écrans avec Gemini (crédits gratuits quotidiens, clé STITCH_API_KEY).' },
  mobbin: { free: false, setup: 'compte', def: { type: 'http', url: 'https://api.mobbin.com/mcp' }, what: '600 000 écrans d\'apps publiées (plan Pro Mobbin, environ 10 $/mois).' },
};
export const MCP_DEFAULT = ['playwright', 'chrome-devtools', 'context7'];
export const MCP_FREE_READY = Object.entries(MCP_CATALOG).filter(([, m]) => m.free && m.setup === 'aucune').map(([k]) => k);

/** Ajoute des serveurs du catalogue à .mcp.json (sans écraser l'existant). */
export function addMcp(root, ids) {
  const p = join(root, '.mcp.json');
  let cur = {};
  if (existsSync(p)) { try { cur = JSON.parse(readFileSync(p, 'utf8')); } catch { throw new Error(`.mcp.json illisible : ${p}`); } }
  cur.mcpServers ??= {};
  const added = [];
  for (const id of ids) {
    const m = MCP_CATALOG[id];
    if (!m) throw new Error(`Serveur inconnu : ${id}. Voir getdesign mcp list.`);
    if (!cur.mcpServers[id]) { cur.mcpServers[id] = m.def; added.push(id); }
  }
  writeFileSync(p, JSON.stringify(cur, null, 2) + '\n');
  return { path: p, added, servers: cur.mcpServers };
}
