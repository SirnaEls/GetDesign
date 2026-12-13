// Banque de design (scraping, éléments, recherche, usage dans un projet), serveur MCP, itérations, concept, seuil qualité.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scrapeToBank, addItem, searchBank, useInProject, readBank, updateSite, findEntry, bankStats } from '../lib/bank.js';
import { describeSnapshot } from '../lib/scrape.js';
import { findBrowser, readRefs } from '../lib/importer.js';
import { installMcp, callTool } from '../lib/mcp.js';
import { iterate, iterationBase, nextIterationFile } from '../lib/iterate.js';
import { conceptState, auditResearch } from '../lib/research.js';
import { belowBar } from '../lib/critic.js';
import { tempDesign, serve } from './helpers.js';
import { fakeApis } from './fake-apis.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');
const SITE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Atelier Nuit</title>
<style>@keyframes rise{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
body{margin:0;font-family:Georgia,serif;background:#0f0e0c;color:#efe9dd}
header{position:sticky;top:0;padding:20px;mix-blend-mode:difference;font:500 14px/1 monospace;letter-spacing:.1em;text-transform:uppercase}
.hero{height:100vh;display:grid;place-items:center}.hero h1{font-size:180px;line-height:.85;letter-spacing:-.04em;margin:0;animation:rise 1.2s cubic-bezier(.2,.7,0,1) both}
section{min-height:700px;padding:120px 40px}.grid{display:grid;grid-template-columns:repeat(12,1fr);gap:24px;max-width:1280px}
a.btn{background:#d9471f;color:#fff;padding:14px 22px;border-radius:999px;transition:transform .45s cubic-bezier(.16,1,.3,1)}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style></head>
<body><header>Atelier · Nuit</header><div class="hero"><h1>Le silence a une forme</h1></div>
<section><h2 style="font-size:64px">Chapitre un</h2><div class="grid"><p style="grid-column:span 5">Un texte assez long pour compter dans la typographie.</p><a class="btn" href="#">Écouter</a></div></section>
<section style="background:#e9e2d3;color:#111"><h2>Chapitre deux</h2><p>Encore du texte.</p></section></body></html>`;

test('scrape → banque : captures, typo, couleurs, mouvement mesurés ; éléments ; recherche ; copie dans le projet', { skip: !findBrowser() && 'pas de navigateur' }, async () => {
  const srv = await serve((req, e, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(SITE); });
  try {
    const { site, cached } = await scrapeToBank(srv.url + '/', { why: 'typo monumentale et silence', circle: 'hors-categorie', tags: 'typo,editorial', mood: 'calme,monumental', source: 'test' });
    assert.equal(cached, false);
    const snap = JSON.parse(readFileSync(join(process.env.GETDESIGN_HOME, 'bank', 'sites', site.id, 'snapshot.json'), 'utf8'));
    assert.equal(snap.typography.scale[0].size, 180);
    assert.equal(snap.typography.scale[0].lineHeight, 0.85);
    assert.equal(snap.colors.backgrounds[0].hex, '#0F0E0C');
    assert.ok(snap.colors.accents.includes('#D9471F'));
    assert.ok(snap.motion.transitions.some(t => /0\.45s · cubic-bezier\(0\.16, 1, 0\.3, 1\)/.test(t)), snap.motion.transitions.join('\n'));
    assert.ok(snap.motion.keyframes.includes('rise'));
    assert.ok(snap.motion.reducedMotion);
    assert.ok(snap.effects.some(x => x.effect === 'mix-blend-mode'));
    assert.ok(site.shots.some(s => s.file === 'hero.jpg') && site.shots.some(s => s.file === 'mobile.jpg') && site.shots.some(s => /^section-/.test(s.file)));
    assert.match(site.fiche, /Échelle : 180px 700\/0\.85 -0\.04em Georgia/);
    // Une URL déjà scrapée n'est pas refaite.
    assert.equal((await scrapeToBank(srv.url, {})).cached, true);

    // Élément : il faut des mesures.
    assert.throws(() => addItem({ site: site.id, type: 'typo', name: 'Titre', spec: 'joli' }), /mesures/);
    assert.throws(() => addItem({ site: site.id, type: 'bidule', name: 'x', spec: 'y'.repeat(30) }), /Type inconnu/);
    const { item, warnings } = addItem({ site: site.id, type: 'typo', name: 'Titre monumental serré', spec: 'Serif 180 px, interligne 0.85, interlettrage -0.04em, une seule ligne par mot', why: 'le texte devient objet', transpose: 'nom de sourate en arabe très grand, seul à l\'écran', shot: 'hero.jpg', mood: 'monumental' });
    assert.deepEqual(warnings, []);
    assert.equal(searchBank('monumental typo')[0].entry.id, item.id);
    assert.equal(searchBank('rien-a-voir-xyz').length, 0);

    // Copie dans le moodboard : image + pattern mesuré + cercle, sans doublon.
    const dir = tempDesign();
    const refs = useInProject(dir, [item.id], { screen: 'Accueil' });
    assert.equal(refs.length, 1);
    const ref = readRefs(dir).refs[0];
    assert.equal(ref.kind, 'type'); assert.equal(ref.circle, 'hors-categorie'); assert.equal(ref.screen, 'Accueil');
    assert.match(ref.patterns[0], /180 px.*→ le texte devient objet → nom de sourate/);
    assert.ok(existsSync(join(dir, 'moodboard', ref.image)));
    assert.equal(useInProject(dir, [item.id]).length, 0);
    assert.ok(readBank().items[0].projects.length);

    // Rejeté : plus proposé.
    updateSite(site.id, { verdict: 'reject' });
    assert.equal(searchBank('monumental').length, 0);
    updateSite(site.id, { verdict: 'keep', score: 5 });
    assert.equal(findEntry(item.id.slice(0, 8)).kind, 'item');
  } finally { await srv.close(); }
});

test('fiche : un relevé se lit comme les notes d\'un designer', () => {
  const t = describeSnapshot({ typography: { families: [{ family: 'Söhne', share: 80 }], scale: [{ size: 96, weight: '500', lineHeight: 0.9, letterSpacing: '-0.03em', transform: 'none', family: 'Söhne', sample: 'Bonjour' }] },
    colors: { backgrounds: [{ hex: '#111111', share: 3 }, { hex: '#F4F1EA', share: 1 }], text: [{ hex: '#FFFFFF' }], accents: ['#FF4D00'] },
    motion: { libraries: ['GSAP', 'Lenis (scroll fluide)'], transitions: ['opacity · 0.6s · cubic-bezier(0.7, 0, 0.2, 1) ×12'], reducedMotion: false } });
  assert.match(t, /Söhne \(80 %/); assert.match(t, /96px 500\/0\.9 -0\.03em/); assert.match(t, /#111111 75 %/); assert.match(t, /GSAP, Lenis/); assert.match(t, /non trouvé/);
});

test('MCP : initialize, liste des outils, recherche et contexte du projet ; .mcp.json fusionné', async () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nUne voix dans le noir.\n');
  const p = spawn(process.execPath, [CLI, 'mcp'], { cwd: join(dir, '..'), env: process.env });
  const lines = [];
  let buf = '';
  p.stdout.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
  const ask = (id, method, params) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  const wait = id => new Promise((ok, ko) => { const t0 = Date.now(); const tick = () => { const m = lines.find(l => l.id === id); if (m) return ok(m); if (Date.now() - t0 > 8000) return ko(new Error('timeout ' + id)); setTimeout(tick, 20); }; tick(); });
  try {
    ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal((await wait(1)).result.serverInfo.name, 'getdesign');
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    ask(2, 'tools/list', {});
    const names = (await wait(2)).result.tools.map(t => t.name);
    for (const n of ['design_context', 'bank_search', 'bank_get', 'bank_scrape', 'bank_add_item', 'bank_use', 'fonts_search', 'icons_search', 'images_search', 'color_check']) assert.ok(names.includes(n), n);
    ask(3, 'tools/call', { name: 'design_context', arguments: {} });
    assert.match((await wait(3)).result.content[0].text, /Une voix dans le noir/);
    ask(4, 'tools/call', { name: 'bank_get', arguments: { id: 'nexistepas' } });
    assert.equal((await wait(4)).result.isError, true);
  } finally { p.kill(); }
  // .mcp.json : on garde les autres serveurs.
  const root = join(dir, '..');
  writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { autre: { command: 'x' }, context7: { command: 'perso' } } }));
  const r = installMcp(root);
  const j = JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8'));
  assert.deepEqual(Object.keys(j.mcpServers).sort(), ['autre', 'chrome-devtools', 'context7', 'getdesign', 'playwright']);
  assert.equal(j.mcpServers.context7.command, 'perso', 'un serveur existant n\'est jamais écrasé');
  assert.deepEqual(r.added.sort(), ['chrome-devtools', 'playwright']);
  assert.ok(!j.mcpServers.mobbin, 'Mobbin (payant) seulement sur demande');
  installMcp(root, { mobbin: true });
  assert.equal(JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')).mcpServers.mobbin.url, 'https://api.mobbin.com/mcp');
  assert.match((await callTool('bank_stats'))[0].text, /sites/);
});

test('itérations : v2, v3… depuis le choix, retours cumulés ; itération écrite par Claude Code enregistrée sans appel', async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['gemini'] }));
  const vdir = join(dir, 'versions', '2026-12-09-accueil');
  mkdirSync(vdir, { recursive: true });
  writeFileSync(join(vdir, 'gemini-1.html'), '<p>un</p>');
  writeFileSync(join(vdir, 'gemini-2.html'), '<p>deux</p>');
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify({ task: 'Accueil mobile', status: { 'gemini-1': 'done', 'gemini-2': 'done' }, feedback: { 'gemini-2.html': { verdict: 'keep' } }, readings: { 'gemini-2': { nom: 'Silence' } } }));
  try {
    const r = await iterate(dir, 'latest', { feedback: 'le nom de la sourate deux fois plus grand', capture: false });
    assert.deepEqual([r.file, r.from], ['v2.html', 'gemini-2.html']);
    const call = f.calls.at(-1);
    assert.match(call.prompt, /deux fois plus grand/); assert.match(call.prompt, /Silence/); assert.match(call.sys, /Ne défais jamais un retour précédent/);
    const r3 = await iterate(dir, 'latest', { feedback: 'moins de gris', capture: false });
    assert.equal(r3.from, 'v2.html');
    assert.match(f.calls.at(-1).prompt, /Retours déjà appliqués[\s\S]*deux fois plus grand/);
    // Itération écrite par Claude Code : pas d'appel API.
    const n = f.calls.length;
    const tmp = join(dir, 'v.html'); writeFileSync(tmp, '<p>claude</p>');
    await assert.rejects(iterate(dir, 'latest', { feedback: 'arabe sur la ligne de base', file: tmp, capture: false }), /focus n'est pas fait/);
    const r4 = await iterate(dir, 'latest', { feedback: 'arabe sur la ligne de base', file: tmp, capture: false, sansRecherche: 'test' });
    assert.equal(f.calls.length, n);
    assert.equal(readFileSync(join(vdir, 'v4.html'), 'utf8'), '<p>claude</p>');
    const meta = JSON.parse(readFileSync(join(vdir, 'meta.json'), 'utf8'));
    assert.deepEqual(meta.iterations.map(i => [i.n, i.from, i.root]), [[2, 'gemini-2.html', 'gemini-2'], [3, 'v2.html', 'gemini-2'], [4, 'v3.html', 'gemini-2']]);
    assert.equal(meta.labels.v4, 'v4'); assert.equal(meta.status.v4, 'done'); assert.equal(r4.n, 4);
    await assert.rejects(iterate(dir, 'latest', { feedback: '' , capture: false }), /Dis ce qu'il faut changer/);
  } finally { await f.close(); }
  assert.equal(iterationBase({ adopted: 'a.html' }, ['a.html']), 'a.html');
  assert.equal(nextIterationFile({}, () => false).file, 'v2.html');
});

test('concept : vide → la recherche est refusée ; seuil qualité : banal, premium, prompt à froid', () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'concept.md'), readFileSync(join(dirname(CLI), '..', 'template', 'design', 'concept.md'), 'utf8'));
  assert.equal(conceptState(dir).filled, false);
  assert.match(auditResearch(dir).issues.join('\n'), /Pas de concept/);
  writeFileSync(join(dir, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nLa voix d\'abord.\n\n## Le territoire\nUne pièce la nuit.\n\n## Le moment signature\nTout s\'éteint au premier son.\n\n## La version à battre\nAccueil sombre façon Spotify.\n');
  assert.equal(conceptState(dir).filled, true);
  assert.doesNotMatch(auditResearch(dir).issues.join('\n'), /Pas de concept/);
  assert.match(auditResearch(dir).issues.join('\n'), /hors catégorie/);
  assert.equal(belowBar({ banal: 4 }), true);
  assert.equal(belowBar({ banal: 2, premium: 6 }), true);
  assert.equal(belowBar({ banal: 2, premium: 8, plus_fort_que_prompt_froid: false }), true);
  assert.equal(belowBar({ banal: 2, premium: 8 }), false);
  assert.ok(bankStats().home.endsWith('bank'));
});

test('scrape : une page de blocage ou une 404 n\'entre pas dans la banque (site gardé comme rejeté)', { skip: !findBrowser() && 'pas de navigateur' }, async () => {
  const srv = await serve((req, e, res) => {
    if (req.url === '/cf') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<title>Just a moment...</title><p>Checking your browser</p>'); }
    res.writeHead(404, { 'content-type': 'text/html' }); res.end('<title>Not found</title>');
  });
  try {
    await assert.rejects(scrapeToBank(srv.url + '/cf'), e => e.kind === 'blocked' && /blocage/.test(e.message));
    await assert.rejects(scrapeToBank(srv.url + '/rien'), /HTTP 404/);
    const s = readBank().sites.find(x => x.url === srv.url + '/cf');
    assert.equal(s.verdict, 'reject'); assert.deepEqual(s.shots, []);
  } finally { await srv.close(); }
});

test('aide complète même redirigée dans un pipe', () => {
  const r = spawnSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
  assert.match(r.stdout, /getdesign refs remove/);
});
