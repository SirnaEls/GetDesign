// Savoir-faire : fichiers du skill, outils MCP (fontes, icônes, images, couleurs), catalogue de skills publics.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { serve } from './helpers.js';
import { KNOWHOW_TOPICS, knowhow, knowhowBrief, pickTopics, fontsSearch, fontCssUrl, filterFonts, iconsSearch, imagesSearch, colorCheck, parseColor, wcagRatio, apcaLc, rgbToOklch, oklchToRgb, toHex } from '../lib/knowhow.js';
import { slopSignals, parseCritique, polishFeedback, retryBrief } from '../lib/critic.js';
import { addSkills, frontmatter, skillDirs, sparsePatterns, addMcp, MCP_CATALOG, MCP_FREE_READY, SKILL_SOURCES } from '../lib/catalog.js';

test('savoir-faire : chaque fichier existe, court, et couvre plusieurs familles', () => {
  for (const t of KNOWHOW_TOPICS) {
    const md = knowhow(t);
    assert.ok(md.length > 1500, `${t} vide`);
    assert.ok(md.length < 9000, `${t} trop long (${md.length})`);
  }
  // Jamais un style imposé : les fichiers de métier citent plusieurs familles.
  for (const t of ['typographie', 'couleur', 'mouvement', 'images', 'mobile']) {
    const n = ['éditorial', 'minimal', 'ludique', 'dense', 'organique', 'brutal', 'chaleureux', 'premium sombre'].filter(f => knowhow(t).toLowerCase().includes(f)).length;
    assert.ok(n >= 4, `${t} : ${n} familles seulement`);
  }
  assert.equal(knowhowBrief(['inconnu']), '');
  assert.match(knowhowBrief(['anti-slop', 'anti-slop']), /Anti-slop/);
  assert.equal(knowhowBrief(['anti-slop', 'anti-slop']).split('# Anti-slop').length, 2, 'sans doublon');
});

test('savoir-faire : domaines choisis d\'après un retour, ou nommés par le critique', () => {
  assert.deepEqual(pickTopics('le titre plus grand et une entrée plus marquée'), ['typographie', 'mouvement']);
  assert.deepEqual(pickTopics('Corrige : titres sages\nDomaines à travailler : couleur, images'), ['couleur', 'images']);
  assert.deepEqual(pickTopics('rien à voir'), []);
});

test('critique : domaines faibles filtrés, repris dans la passe de finition et la reprise', () => {
  const c = parseCritique('```json\n{"banal": 5, "domaines_faibles": ["Typographie", "inventé", "mouvement"], "correctif": "x"}\n```');
  assert.deepEqual(c.domaines_faibles, ['typographie', 'mouvement']);
  assert.match(polishFeedback(c), /Domaines à travailler : typographie, mouvement/);
  const brief = retryBrief(c);
  assert.match(brief, /# Typographie/);
  assert.match(brief, /# Mouvement/);
});

test('signaux mécaniques : eyebrows, flèches, transition all, crème + terracotta', () => {
  const html = '<style>.a{text-transform:uppercase;letter-spacing:.12em}.b{text-transform:uppercase;letter-spacing:.1em}.c{text-transform:uppercase;letter-spacing:.2em} body{background:#F4F1EA;color:#D97757;transition: all .3s}@media (prefers-reduced-motion: reduce){}</style><a>Voir →</a><a>Lire →</a><button>Go →</button>';
  const s = slopSignals(html).join('\n');
  for (const re of [/eyebrow/, /→/, /transition: all/, /Crème \+ terracotta/]) assert.match(s, re);
  assert.equal(slopSignals('<style>h1{letter-spacing:-.02em}</style><a>Écouter</a>').length, 0);
});

test('couleur : conversions, contrastes WCAG et APCA, rampe, sombre', () => {
  assert.equal(toHex(parseColor('#fff')), '#FFFFFF');
  assert.equal(toHex(parseColor('rgb(255, 0, 0)')), '#FF0000');
  const [L, C, H] = rgbToOklch(parseColor('#c2410c'));
  assert.equal(toHex(oklchToRgb([L, C, H])), '#C2410C', 'aller-retour OKLCH');
  assert.equal(wcagRatio([1, 1, 1], [0, 0, 0]).toFixed(0), '21');
  assert.equal(wcagRatio(parseColor('#fff'), parseColor('#777')).toFixed(2), '4.48');
  assert.ok(Math.abs(apcaLc(parseColor('#000'), parseColor('#fff')) - 106) < 1.5);
  assert.ok(apcaLc(parseColor('#fff'), parseColor('#000')) < -100);
  const out = colorCheck({ pairs: ['#ffffff sur #777777'], ramp: '#c2410c', dark: ['#f5efe6'] });
  assert.match(out, /4\.48:1 AA grand texte/);
  assert.match(out, /950 {2}#/);
  assert.match(out, /Sombre pour #f5efe6 : #1/);
  assert.throws(() => parseColor('bleu'), /illisible/);
});

test('fontes : catalogue Google Fonts mis en cache, filtres, URL css2', async () => {
  const meta = { familyMetadataList: [
    { family: 'Inter', category: 'Sans Serif', subsets: ['latin', 'menu'], axes: [{ tag: 'wght', min: 100, max: 900 }], fonts: { 400: {} }, popularity: 1, designers: ['Rasmus'] },
    { family: 'Fraunces', category: 'Serif', subsets: ['latin'], axes: [{ tag: 'wght', min: 100, max: 900 }, { tag: 'SOFT', min: 0, max: 100 }, { tag: 'opsz', min: 9, max: 144 }], fonts: { 400: {}, '400i': {} }, popularity: 180, designers: ['Undercase'] },
    { family: 'Amiri', category: 'Serif', subsets: ['arabic', 'latin'], axes: [], fonts: { 400: {}, 700: {} }, popularity: 120, designers: ['Khaled Hosny'] },
  ] };
  const s = await serve((req, e, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(")]}'\n" + JSON.stringify(meta)); });
  process.env.GETDESIGN_FONTS_URL = s.url + '/metadata/fonts';
  try {
    const t = await fontsSearch({ script: 'arabic' });
    assert.match(t, /Amiri/);
    assert.doesNotMatch(t, /Fraunces/);
    assert.match(t, /family=Amiri:wght@400;700/);
    await fontsSearch({ category: 'serif' });
    assert.equal(s.requests.length, 1, 'catalogue en cache');
    const list = JSON.parse(readFileSync(join(process.env.GETDESIGN_HOME, 'cache', 'google-fonts.json'), 'utf8'));
    assert.deepEqual(filterFonts(list, { fresh: true }).map(f => f.family), ['Fraunces', 'Amiri'].sort((a, b) => a === 'Amiri' ? -1 : 1));
    assert.deepEqual(filterFonts(list, { axis: ['opsz'] }).map(f => f.family), ['Fraunces']);
    assert.equal(fontCssUrl(list.find(f => f.family === 'Fraunces')), 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght,SOFT@9..144,100..900,0..100&display=swap');
    assert.match(await fontsSearch({ query: 'zzz' }), /Aucune fonte/);
  } finally { delete process.env.GETDESIGN_FONTS_URL; await s.close(); }
});

test('icônes et images : Iconify et Openverse sans clé, Unsplash avec clé', async () => {
  const s = await serve((req, e, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/search') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ icons: ['ph:play', 'lucide:play', 'ph:play-fill'], collections: { ph: { name: 'Phosphor' } } })); }
    if (u.pathname.endsWith('.svg')) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end('<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>'); }
    if (u.pathname === '/v1/images/') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ results: [{ title: 'Lumière', url: 'https://img/1.jpg', creator: 'Ana', license: 'by', license_version: '4.0', width: 1200, height: 1600 }] })); }
    if (u.pathname === '/search/photos') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ results: [{ alt_description: 'mosquée', urls: { regular: 'https://u/1' }, user: { name: 'Sam' }, width: 10, height: 20, links: { html: 'https://u/p' } }] })); }
    res.writeHead(404); res.end();
  });
  Object.assign(process.env, { GETDESIGN_ICONIFY_URL: s.url, GETDESIGN_OPENVERSE_URL: s.url, GETDESIGN_UNSPLASH_URL: s.url });
  try {
    const i = await iconsSearch({ query: 'play', svg: 2 });
    assert.match(i, /ph \(Phosphor\) : play, play-fill/);
    assert.match(i, /<svg/);
    assert.equal(s.requests.filter(r => r.url.endsWith('.svg')).length, 2);
    const o = await imagesSearch({ query: 'light', orientation: 'portrait' });
    assert.match(o, /Openverse/); assert.match(o, /© Ana · CC BY 4.0/);
    assert.ok(s.requests.some(r => r.url.includes('aspect_ratio=tall')));
    const u = await imagesSearch({ query: 'light', key: 'k1' });
    assert.match(u, /Unsplash/); assert.match(u, /Sam \/ Unsplash/);
    assert.equal(s.requests.find(r => r.url.startsWith('/search/photos')).headers.authorization, 'Client-ID k1');
  } finally { for (const k of ['GETDESIGN_ICONIFY_URL', 'GETDESIGN_OPENVERSE_URL', 'GETDESIGN_UNSPLASH_URL']) delete process.env[k]; await s.close(); }
});

test('skills publics : clone, bibliothèque + INDEX, licence, actifs sans écraser les skills getdesign', () => {
  const base = mkdtempSync(join(tmpdir(), 'gd-git-'));
  const repo = join(base, 'emilkowalski__skills');
  const sk = (n, extra = '') => { mkdirSync(join(repo, 'skills', n), { recursive: true }); writeFileSync(join(repo, 'skills', n, 'SKILL.md'), `---\nname: ${n}\ndescription: >\n  Animer ${n}\n  avec soin\n---\n# ${n}\n${extra}`); };
  sk('animate'); sk('choreograph'); sk('ask-sonner'); sk('design-craft');
  writeFileSync(join(repo, 'LICENSE'), 'MIT License');
  writeFileSync(join(repo, 'skills', 'animate', 'big.zip'), 'zip');
  const g = a => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g(['init', '-q']); g(['add', '.']); g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x']);
  process.env.GETDESIGN_GIT_BASE = base;
  try {
    const root = mkdtempSync(join(tmpdir(), 'gd-app-'));
    const r = addSkills(root, ['emil']);
    const ext = join(root, '.claude', 'skills', 'design-savoir-faire', 'externes');
    assert.deepEqual(r.installed.map(x => x.name).sort(), ['animate', 'choreograph', 'design-craft'], 'ask-sonner exclu par le catalogue');
    assert.ok(existsSync(join(ext, 'animate', 'LICENSE.upstream')), 'licence amont jointe');
    assert.ok(!existsSync(join(ext, 'animate', 'big.zip')));
    const index = readFileSync(join(ext, 'INDEX.md'), 'utf8');
    assert.match(index, /\*\*animate\*\* \(emilkowalski\/skills, MIT\) : Animer animate avec soin/);
    assert.equal(JSON.parse(readFileSync(join(ext, 'choreograph', '.source.json'), 'utf8')).repo, 'emilkowalski/skills');
    // Actifs : jamais par-dessus un skill getdesign (design-*) ni un skill de l'utilisateur.
    mkdirSync(join(root, '.claude', 'skills', 'choreograph'), { recursive: true });
    writeFileSync(join(root, '.claude', 'skills', 'choreograph', 'SKILL.md'), 'le mien');
    const a = addSkills(root, ['emil'], { active: true });
    assert.deepEqual(a.installed.map(x => x.name), ['animate']);
    assert.deepEqual(a.skipped.map(x => x.name).sort(), ['choreograph', 'design-craft']);
    assert.equal(readFileSync(join(root, '.claude', 'skills', 'choreograph', 'SKILL.md'), 'utf8'), 'le mien');
    assert.throws(() => addSkills(root, ['inconnu']), /Source inconnue/);
    // Dépôt injoignable : échec signalé, pas d'exception.
    rmSync(join(process.env.GETDESIGN_HOME, 'vendor', 'greensock__gsap-skills'), { recursive: true, force: true });
    const f = addSkills(root, ['gsap']);
    assert.equal(f.failed[0].id, 'gsap');
  } finally { delete process.env.GETDESIGN_GIT_BASE; }
});

test('catalogue : sources et MCP cohérents ; mcp add sans écraser', () => {
  assert.equal(new Set(SKILL_SOURCES.map(s => s.id)).size, SKILL_SOURCES.length);
  for (const s of SKILL_SOURCES) { assert.match(s.license, /^(MIT|Apache-2\.0|CC-BY-4\.0)$/, s.id); assert.ok(s.repo.includes('/')); }
  assert.deepEqual(sparsePatterns({ dir: 'skills', only: ['a'] }), ['/LICENSE*', '/license*', '/skills/a/']);
  assert.deepEqual(sparsePatterns({ dir: '.', only: ['refactoring-ui'] }).at(-1), '/refactoring-ui/');
  assert.deepEqual(frontmatter("---\nname: a\ndescription: 'It''s ok'\n---"), { name: 'a', description: "It's ok" });
  assert.ok(MCP_FREE_READY.includes('playwright') && !MCP_FREE_READY.includes('mobbin') && !MCP_FREE_READY.includes('figma'));
  assert.equal(MCP_CATALOG.mobbin.free, false);
  const root = mkdtempSync(join(tmpdir(), 'gd-mcp-'));
  writeFileSync(join(root, '.mcp.json'), JSON.stringify({ mcpServers: { shadcn: { command: 'mien' } } }));
  const r = addMcp(root, MCP_FREE_READY);
  assert.ok(!r.added.includes('shadcn'));
  assert.equal(r.servers.shadcn.command, 'mien');
  assert.throws(() => addMcp(root, ['nope']), /inconnu/);
  assert.ok(skillDirs({ dir: 'nope' }, root).length === 0);
  assert.equal(sparsePatterns({ paths: ['.'] }), undefined);
  assert.deepEqual(sparsePatterns({ dirs: ['a/skills', 'b/skills'] }).slice(2), ['/a/skills/', '/b/skills/']);
  for (const d of ['a/skills/x', 'b/skills/y', 'b/skills/z']) { mkdirSync(join(root, d), { recursive: true }); writeFileSync(join(root, d, 'SKILL.md'), '---\nname: n\n---'); }
  assert.equal(skillDirs({ dirs: ['a/skills', 'b/skills'], except: ['z'] }, root).length, 2);
  assert.ok(MCP_CATALOG.dembrandt.free && MCP_CATALOG.canva.setup === 'compte' && MCP_FREE_READY.includes('a11y'));
});

test('skills getdesign : chaque SKILL.md a un nom égal à son dossier et une description', () => {
  const base = new URL('../template/skills/', import.meta.url).pathname;
  for (const n of readdirSync(base)) {
    const fm = frontmatter(readFileSync(join(base, n, 'SKILL.md'), 'utf8'));
    assert.equal(fm.name, n);
    assert.ok(fm.description.length > 40 && fm.description.length < 1024, n);
  }
  assert.ok(readdirSync(base).includes('design-refonte'));
});
