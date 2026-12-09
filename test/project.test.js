// Vue projet : versions rangées par écran, choix final, direction qui alimente les tokens, composants extraits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rootVars, googleFonts, applyVarsToTokens, screenOf, versionsByScreen, adoptProposal, adoptDirection, revertDirection, projectSummary } from '../lib/project.js';
import { parseComponents, extractComponents } from '../lib/components.js';
import { startServer } from '../lib/server.js';
import { tempDesign, serve, sse } from './helpers.js';
import { listComponents, listBrand } from '../lib/context.js';
import { init } from '../lib/init.js';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';

const TPL = join(dirname(fileURLToPath(import.meta.url)), '..', 'template', 'design');

const PROPOSAL = `<!doctype html><head><link rel="stylesheet" href="/tokens.css">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,700&amp;family=IBM+Plex+Sans:wght@400;500&display=swap" rel="stylesheet">
<style>:root { /* lecture */ --color-bg: #F3EEE6; --color-fg: #1B1A17; --color-accent: #B4532A; --color-gold: #C9A227;
  --font-display: "Fraunces", serif; --font-body: "IBM Plex Sans", sans-serif; --radius-lg: 2px; --color-focus: var(--color-accent); --hero-h: 60vh; }
body { background: var(--color-bg) }</style></head><body><h1>Al-Fatiha</h1></body>`;

/** Projet réel : template de getdesign init + écrans du parcours + deux comparaisons. */
function project() {
  const dir = tempDesign();
  cpSync(TPL, dir, { recursive: true, force: true });
  writeFileSync(join(dir, 'parcours.md'), '# Parcours\n\n## Écouter\n1. Accueil (`screen-home`) : reprise\n2. Lecteur (`screen-player`) : écoute\n3. Recherche (`screen-search`) : trouver\n');
  writeFileSync(join(dir, 'vision.md'), '# Vision\n\nUne app de récitation calme et précise, pensée pour la pratique quotidienne.\n');
  const version = (id, meta, files) => {
    const v = join(dir, 'versions', id);
    mkdirSync(v, { recursive: true });
    for (const [f, html] of Object.entries(files)) writeFileSync(join(v, f), html);
    writeFileSync(join(v, 'meta.json'), JSON.stringify(meta));
  };
  version('v-home', { task: 'Accueil mobile : reprise de la dernière écoute', createdAt: '2026-12-08T10:00:00Z',
    readings: { claude: { nom: 'Revue calme', famille: 'editorial', these: 'Lire avant d\'écouter' }, gpt: { nom: 'Grille', famille: 'ludique' } },
    feedback: { 'claude.html': { verdict: 'keep', reason: 'la serif apaise' }, 'gpt.html': { verdict: 'reject', reason: 'trop de couleurs' } } },
  { 'claude.html': PROPOSAL, 'gpt.html': '<p>gpt</p>', 'gemini.html': '<p>gemini</p>' });
  version('v-player', { task: 'Écran de lecture', screen: 'Lecteur', createdAt: '2026-12-08T11:00:00Z' }, { 'claude.html': '<p>x</p>' });
  return dir;
}

test('variables :root et polices Google d\'une proposition', () => {
  const v = rootVars(PROPOSAL);
  assert.equal(v['--color-accent'], '#B4532A');
  assert.equal(v['--font-display'], '"Fraunces", serif');
  assert.deepEqual(googleFonts(PROPOSAL), [{ family: 'Fraunces', source: 'google', weights: [400, 700] }, { family: 'IBM Plex Sans', source: 'google', weights: [400, 500] }]);
});

test('tokens : noms existants gardés, nouveaux ajoutés, alias conservés, variables inconnues ignorées', () => {
  const tokens = JSON.parse(readFileSync(join(TPL, 'tokens.json'), 'utf8'));
  const r = applyVarsToTokens(tokens, rootVars(PROPOSAL));
  assert.equal(tokens.color.accent.$value, '#B4532A');
  assert.equal(tokens.color.accent.$description, 'Action principale, une seule par écran');
  assert.equal(tokens.color.gold.$value, '#C9A227');
  assert.equal(tokens.radius.lg.$value, '2px');
  assert.equal(tokens.color.focus.$value, '{color.accent}');
  assert.ok(r.added.includes('color.gold'));
  assert.ok(r.changed.includes('font.display'));
  assert.ok(!JSON.stringify(tokens).includes('60vh'), 'variable hors tokens (--hero-h) ignorée');
});

test('versions rangées par écran : écran explicite, ou déduit du parcours ; choix final et raisons', () => {
  const dir = project();
  assert.equal(screenOf({ task: 'Accueil mobile' }, [{ name: 'Accueil', id: 'screen-home' }]), 'Accueil');
  assert.equal(screenOf({ task: 'Truc', label: 'Onboarding' }, []), 'Onboarding');
  adoptProposal(dir, 'v-home', 'claude.html');
  const g = versionsByScreen(dir);
  assert.deepEqual(g.map(x => x.screen), ['Accueil', 'Lecteur']);
  const home = g[0];
  assert.equal(home.final.file, 'claude.html');
  assert.equal(home.final.reason, 'la serif apaise');
  assert.equal(home.final.reading.famille, 'editorial');
  assert.deepEqual(home.versions[0].rejected, [{ file: 'gpt.html', reason: 'trop de couleurs' }]);
  assert.deepEqual(home.versions[0].undecided, ['gemini']);
  assert.equal(g[1].final, null);
  assert.throws(() => adoptProposal(dir, 'v-home', 'nope.html'), /Pas de proposition/);
});

test('direction du projet : tokens, polices, build et vue projet ; annulable', async () => {
  const dir = project();
  let p = projectSummary(dir);
  assert.equal(p.tokensDefault, true);
  assert.match(p.todo[0], /Choisir la direction du projet/);
  assert.deepEqual(p.screens.map(s => [s.screen, s.status]), [['Accueil', 'en cours'], ['Lecteur', 'en cours'], ['Recherche', 'à explorer']]);
  assert.match(p.vision, /récitation calme/);

  const d = await adoptDirection(dir, 'v-home', 'claude.html');
  assert.equal(d.famille, 'editorial');
  assert.equal(d.screen, 'Accueil');
  assert.deepEqual(d.fonts, ['Fraunces', 'IBM Plex Sans']);
  const css = readFileSync(join(dir, 'build', 'tokens.css'), 'utf8');
  assert.match(css, /--color-accent: #B4532A/);
  assert.match(css, /family=Fraunces/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'design.config.json'), 'utf8')).fonts.map(f => f.family), ['Fraunces', 'IBM Plex Sans', 'Geist Mono'], 'la mono, non redéfinie, reste chargée');
  assert.ok(existsSync(join(dir, 'versions', 'v-home', 'tokens.avant.json')));

  p = projectSummary(dir);
  assert.equal(p.tokensDefault, false);
  assert.equal(p.direction.familleNom, 'Éditorial');
  assert.equal(p.fonts.display, 'Fraunces');
  assert.ok(p.palette.some(c => c.hex === '#B4532A'));
  assert.equal(p.screens[0].status, 'choisi');
  assert.ok(!p.todo.some(t => /Choisir la direction/.test(t)));
  assert.ok(p.todo.some(t => /« Lecteur »/.test(t)));
  assert.ok(p.todo.some(t => /Explorer l'écran « Recherche »/.test(t)));

  await revertDirection(dir);
  assert.equal(JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).color.accent.$value, '#2F5BFF');
  assert.equal(projectSummary(dir).direction, null);
  await assert.rejects(adoptDirection(dir, 'v-home', 'gpt.html'), /aucune variable dans :root/);
});

test('composants : extraits de la direction retenue, avec les tokens, sans écraser l\'existant', async () => {
  assert.deepEqual(parseComponents('intro\n### Bouton lecture\nLance la récitation.\n```html\n<button>▶</button>\n```\n### vide\nrien').map(c => [c.name, c.purpose]), [['bouton-lecture', 'Lance la récitation.']]);
  const api = await serve((req, e, res) => sse(res, [
    { data: { type: 'content_block_delta', delta: { type: 'text_delta', text: '### carte-recitateur\nCarte d\'un récitateur.\n```html\n<link rel="stylesheet" href="/tokens.css"><div class="c">Mishary Alafasy</div>\n```\n### boutons\nActions.\n```html\n<button>Écouter</button>\n```' } } },
    { data: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } },
  ]));
  Object.assign(process.env, { ANTHROPIC_BASE_URL: api.url, ANTHROPIC_API_KEY: 'a' });
  const saved = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY };
  delete process.env.OPENAI_API_KEY; delete process.env.GEMINI_API_KEY;
  try {
    const dir = project();
    // Claude réactivé pour ce projet (Gemini seul par défaut).
    const cfg = join(dir, 'design.config.json');
    writeFileSync(cfg, JSON.stringify({ ...(existsSync(cfg) ? JSON.parse(readFileSync(cfg, 'utf8')) : {}), providers: ['claude'], models: { judge: 'claude' } }));
    // Un projet créé par une ancienne version de init a encore le bouton d'exemple : il ne compte pas.
    cpSync(join(TPL, '..', 'legacy', 'components', 'boutons.html'), join(dir, 'components', 'boutons.html'));
    assert.deepEqual(listComponents(dir), []);
    await assert.rejects(extractComponents(dir), /Aucune direction retenue/);
    await adoptDirection(dir, 'v-home', 'claude.html');
    const r = await extractComponents(dir);
    assert.deepEqual(r.written, ['carte-recitateur', 'boutons'], 'l\'exemple du template est remplacé');
    assert.deepEqual(r.skipped, []);
    const again = await extractComponents(dir);
    assert.deepEqual(again.skipped, ['carte-recitateur', 'boutons'], 'un composant de l\'app n\'est pas écrasé sans --force');
    assert.match(readFileSync(join(dir, 'components', 'carte-recitateur.html'), 'utf8'), /tokens\.css[\s\S]*Mishary Alafasy/);
    assert.match(api.requests[0].body.messages[0].content[0].text ?? JSON.stringify(api.requests[0].body.messages), /Al-Fatiha/);
    const r2 = await extractComponents(dir, { force: true });
    assert.ok(r2.written.includes('boutons'));
    assert.deepEqual(projectSummary(dir).components, ['boutons', 'carte-recitateur']);
    assert.match(readFileSync(join(dir, 'components', 'boutons.html'), 'utf8'), /<link rel="stylesheet" href="\/tokens.css">\n<button>Écouter/);
  } finally {
    await api.close(); delete process.env.ANTHROPIC_BASE_URL;
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});

test('Studio : choisir puis faire de la proposition la direction du projet', async () => {
  const dir = project();
  const port = 48000 + Math.floor(Math.random() * 1500);
  const server = await startServer(dir, { port, open: false });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(async r => ({ status: r.status, ...(await r.json()) }));
  try {
    assert.equal((await post('/api/adopt', { version: 'v-home', file: 'claude.html' })).adopted, 'claude.html');
    const d = await post('/api/adopt', { version: 'v-home', file: 'claude.html', direction: true });
    assert.ok(d.changed.includes('color.accent'));
    const all = await fetch(base + '/api/design').then(r => r.json());
    assert.equal(all.project.direction.version, 'v-home');
    assert.equal(all.byScreen[0].final.file, 'claude.html');
    assert.deepEqual(all.screens, ['Accueil', 'Lecteur', 'Recherche']);
    assert.match(await fetch(base + '/tokens.css').then(r => r.text()), /#B4532A/);
    assert.equal((await post('/api/adopt', { version: 'v-home', file: 'x.html' })).status, 400);
    await post('/api/direction/revert', {});
    assert.doesNotMatch(await fetch(base + '/tokens.css').then(r => r.text()), /#B4532A/);
  } finally { await new Promise(ok => server.close(ok)); }
});

test('init : aucun exemple métier copié ; les anciens exemples ne s\'affichent plus', async () => {
  const root = mkdtempSync(join(tmpdir(), 'getdesign-init-'));
  await init(root, {});
  assert.deepEqual(readdirSync(join(root, 'design', 'components')).filter(f => !f.startsWith('.')), []);
  assert.deepEqual(readdirSync(join(root, 'design', 'brand')).filter(f => !f.startsWith('.')), []);
  const dir = join(root, 'design');
  cpSync(join(TPL, '..', 'legacy', 'brand', 'logo.svg'), join(dir, 'brand', 'logo.svg'));
  writeFileSync(join(dir, 'brand', 'mon-logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  assert.deepEqual(listBrand(dir), ['mon-logo.svg']);
  // Aucun texte de facturation nulle part dans le Studio ni le template.
  const studio = readFileSync(join(TPL, '..', '..', 'studio', 'app.js'), 'utf8');
  assert.doesNotMatch(studio, /[Ff]acture|Atelier Nord|Studio Lumen|Maison Vey|camille@/);
});
