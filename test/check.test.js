// Fiabilité : garde-fou avant critique, comportement d'app, parcours joué, lint des tokens, anti-convergence, status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, existsSync, readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tempDesign } from './helpers.js';
import { fakeApis } from './fake-apis.js';
import { findBrowser } from '../lib/importer.js';
import { checkFile, neighborRefs, contrastRatio } from '../lib/check.js';
import { lintText, parseColor, duplicateRules } from '../lib/lint.js';
import { conceptCheck, conceptSimilarity, subjectCliches, rememberConcept } from '../lib/convergence.js';
import { projectStatus, formatStatus, writeNote, screensInHtml } from '../lib/status.js';
import { projectSummary } from '../lib/project.js';
import { propose, critiqueFile } from '../lib/craft.js';
import { slopSignals } from '../lib/critic.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');
const noBrowser = !findBrowser() && 'pas de navigateur';

const TOKENS = {
  color: { bg: { $value: '#F7F6F3' }, fg: { $value: '#17161A' }, accent: { $value: '#2F5BFF' }, focus: { $value: '{color.accent}' } },
  font: { body: { $value: '"Geist", ui-sans-serif, sans-serif' } },
  space: { 2: { $value: '0.5rem' }, 4: { $value: '1rem' }, 6: { $value: '1.5rem' } },
  radius: { md: { $value: '8px' }, full: { $value: '999px' } },
  $themes: { dark: { color: { bg: { $value: '#0F0F11' } } } },
};

test('lint : couleurs, polices, rayons, espacements hors tokens, avec le token le plus proche', () => {
  const html = `<style>
:root { --bg: #0C0A09; --ok: #2f5bff; }
body { background: #0f0f11; color: #17161A; font-family: "Geist", "Playfair Display", serif; }
.c { border-radius: 8px 10px; padding: 1rem 13px; gap: 24px; box-shadow: 0 2px 4px rgba(0,0,0,.3); margin: 0 auto; }
.d { color: rgb(201, 162, 39); border-radius: 50%; }
</style><p style="color:#abcdef">x</p>`;
  const r = lintText(html, TOKENS);
  const by = t => r.issues.filter(x => x.type === t).map(x => x.value);
  assert.deepEqual(by('couleur').sort(), ['#0C0A09', '#abcdef', 'rgb(201, 162, 39)'].sort(), 'thème sombre, alias et noir translucide acceptés');
  assert.deepEqual(by('police'), ['Playfair Display']);
  assert.deepEqual(by('rayon'), ['10px']);
  assert.deepEqual(by('espacement'), ['13px']);
  const bg = r.issues.find(x => x.value === '#0C0A09');
  assert.equal(bg.line, 2);
  assert.match(bg.suggestion, /var\(--color-bg\) #0f0f11/);
  assert.deepEqual(parseColor('#abc'), [170, 187, 204]);
  assert.deepEqual(parseColor('hsl(0, 100%, 50%)'), [255, 0, 0]);
});

test('lint : règle CSS en double qui se contredit, tic des étiquettes entre crochets', () => {
  assert.deepEqual(duplicateRules('.a{color:red;padding:4px}.b{x:1}.a{padding:8px}@media (min-width:1px){.a{padding:2px}}'), [{ selector: '.a', props: ['padding : 4px puis 8px'] }]);
  const r = lintText('<style>.a{color:#17161A}</style><span>[ LECTURE ]</span><span>[01]</span>', TOKENS);
  assert.ok(r.issues.some(x => x.type === 'tic'));
  assert.ok(slopSignals('<p>[ LECTURE ] et [ NOUVEAU ]</p>').some(x => /crochets/.test(x)));
});

test('concept check : ressemblance avec le concept d\'un autre projet, clichés du sujet', () => {
  const other = tempDesign();
  writeFileSync(join(other, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nChaque voix a sa nuit : une teinte par récitateur colore toute l\'application, le lecteur fait défiler les versets au lieu d\'un compteur.\n\n## Le territoire\nLa nuit, la voix, la lumière basse d\'une lampe.\n');
  rememberConcept(other, { name: 'Projet A' });
  const dir = tempDesign();
  writeFileSync(join(dir, 'brief.md'), 'Une app pour écouter le Coran et réviser les sourates.');
  writeFileSync(join(dir, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nChaque voix a sa nuit : une teinte par récitateur colore l\'écran, le lecteur fait défiler les versets.\n\n## Le territoire\nMotifs géométriques et accents dorés, la lumière basse d\'une lampe.\n\n## Ce qu\'on s\'interdit\nLe vert mosquée.\n');
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify({ color: { bg: { $value: '#14110D' }, accent: { $value: '#C9A227' } } }));
  const r = conceptCheck(dir, { name: 'Murajaa' });
  assert.equal(r.ok, false);
  assert.equal(r.similar[0].name, 'Projet A');
  assert.ok(r.similar[0].phrases.includes('voix nuit') || r.similar[0].shared.includes('voix'));
  const words = r.cliches.find(c => c.where === 'concept');
  assert.ok(words.found.some(x => /geometrique/.test(x)), 'motifs géométriques repérés');
  assert.ok(!words.found.some(x => /vert/.test(x)), '« ce qu\'on s\'interdit » n\'est pas compté');
  assert.ok(r.cliches.some(c => c.where === 'tokens' && /or/.test(c.found[0])), 'accent doré repéré dans la palette');
  // Un concept d'un autre domaine, sans cliché : rien à signaler.
  const free = tempDesign();
  writeFileSync(join(free, 'brief.md'), 'Un carnet pour suivre ses plantes.');
  writeFileSync(join(free, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nUn herbier qui se remplit : chaque plante devient une planche gravée, datée, annotée à la main au fil des arrosages et des saisons.\n');
  assert.equal(conceptCheck(free).ok, true);
  assert.ok(conceptSimilarity('a b', 'c d').score === 0);
  assert.deepEqual(subjectCliches({ brief: 'banque', concept: '## L\'idée\nUn coffre bleu marine.' })[0].found, ['bleu marine']);
});

test('propose : fichiers voisins embarqués, brouillon de /tmp gardé dans design/work, écrans couverts ; status', async () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'parcours.md'), '# Parcours\n\n## Parcours 1\n- Étapes :\n  1. Accueil (`accueil`) : reprise\n  2. Lecteur (`lecteur`) : écoute\n  3. Réglages (`reglages`) : options\n');
  const tmp = mkdtempSync(join(tmpdir(), 'session-'));
  mkdirSync(join(tmp, 'data'));
  writeFileSync(join(tmp, 'data', 'items.json'), '[1,2]');
  const html = '<div data-screen="accueil">A</div><div data-screen="lecteur">L</div><script>fetch(`data/items.json`)</script><img src="cover.jpg">';
  writeFileSync(join(tmp, 'proto.html'), html);
  writeFileSync(join(tmp, 'cover.jpg'), 'x');
  assert.deepEqual(neighborRefs(html, tmp).sort(), ['cover.jpg', 'data']);
  assert.deepEqual(screensInHtml(html, [{ name: 'Accueil', id: 'accueil' }, { name: 'Lecteur', id: 'lecteur' }, { name: 'Réglages', id: 'reglages' }]), ['Accueil', 'Lecteur']);
  const r = await propose(dir, 'Prototype complet', { files: [join(tmp, 'proto.html')], screen: 'Prototype', capture: false });
  assert.ok(existsSync(join(r.dir, 'data', 'items.json')), 'data/ copié avec le rendu');
  assert.ok(existsSync(join(r.dir, 'cover.jpg')));
  assert.ok(existsSync(join(dir, 'work', 'proto.html')), 'copie gardée dans design/work');
  assert.ok(existsSync(join(dir, 'work', 'data', 'items.json')));
  const meta = JSON.parse(readFileSync(join(r.dir, 'meta.json'), 'utf8'));
  assert.deepEqual(meta.covers, ['Accueil', 'Lecteur']);
  assert.equal(meta.sources['claude-1'], 'design/work/proto.html');
  const sc = Object.fromEntries(projectSummary(dir).screens.map(s => [s.screen, s.status]));
  assert.equal(sc.Accueil, 'couvert'); assert.equal(sc.Lecteur, 'couvert'); assert.equal(sc['Réglages'], 'à explorer');
  assert.ok(!projectSummary(dir).todo.some(t => /Accueil/.test(t)), 'un écran du prototype n\'est plus « à explorer »');
  writeNote(dir, 'finition du lecteur en cours');
  const st = projectStatus(dir);
  assert.equal(st.last.kind, 'proposition');
  assert.equal(st.file, `versions/${r.id}/claude-1.html`);
  assert.equal(st.note.note, 'finition du lecteur en cours');
  assert.ok(st.todo.some(t => /Contrôler claude-1\.html/.test(t)));
  assert.ok(st.work.some(w => w.path === 'work/proto.html'));
  const txt = formatStatus(st);
  assert.match(txt, /Dernière étape : proposition/); assert.match(txt, /Réglages \(à explorer\)/);
  const out = spawnSync(process.execPath, [CLI, 'status', '--note', 'reprise demain'], { cwd: join(dir, '..'), encoding: 'utf8', env: { ...process.env, GETDESIGN_NO_OPEN: '1' } });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /reprise demain/);
});

test('contraste : ratio WCAG', () => {
  assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255])), 21);
  assert.ok(contrastRatio([0x77, 0x77, 0x77], [255, 255, 255]) < 4.5);
});

const APP = `<!doctype html><html><head><meta name=viewport content="width=device-width"><style>
body { margin: 0; font: 16px sans-serif; background: #fff; color: #111; }
.screen { position: absolute; inset: 0 0 72px 0; overflow: auto; padding: 16px; background: #fff; }
.screen.off { display: none; }
nav { position: fixed; left: 0; right: 0; bottom: 0; height: 72px; background: #222; display: flex; z-index: 5; }
nav button { flex: 1; color: #fff; background: none; border: 0; font: inherit; }
.ghost { color: #ddd; }
.tiny { width: 20px; height: 20px; padding: 0; }
.wide { width: 700px; height: 8px; background: #111; }
.under { position: fixed; bottom: 20px; left: 16px; z-index: 1; }
@keyframes pulse { to { opacity: .4 } } .pulse { animation: pulse 1s infinite alternate; width: 40px; height: 40px; background: #111; }
</style></head><body>
<section class="screen" data-screen="accueil" id="a"><h1>Accueil</h1><p class="ghost">Texte pâle</p><button class="tiny">i</button><div class="pulse"></div><div class="wide"></div></section>
<section class="screen off" data-screen="lecteur" id="b"><h1>Lecteur</h1></section>
<p class="under">Verset coupé par la barre</p>
<nav><button onclick="a.classList.remove('off');b.classList.add('off')">Accueil</button><button onclick="b.classList.remove('off');a.classList.add('off')">Lecteur</button></nav>
</body></html>`;

test('check : comportement d\'app (écrans, texte masqué, cibles, débordement, contraste, reduced-motion) et parcours joué', { skip: noBrowser }, async () => {
  const dir = tempDesign();
  const root = mkdtempSync(join(tmpdir(), 'proto-'));
  writeFileSync(join(root, 'app.html'), APP);
  const r = await checkFile(join(root, 'app.html'), { design: dir, walk: true, screens: [{ name: 'Accueil', id: 'accueil' }, { name: 'Lecteur', id: 'lecteur' }, { name: 'Réglages', id: 'reglages' }], shotsDir: join(root, 'shots') });
  const codes = new Set(r.problems.map(x => x.code));
  for (const c of ['texte-masque', 'cibles', 'debordement', 'contraste', 'reduced-motion', 'parcours']) assert.ok(codes.has(c), `${c} attendu : ${JSON.stringify(r.problems.map(x => x.message))}`);
  assert.equal(r.ok, true, 'rien de bloquant');
  assert.ok(r.problems.find(x => x.code === 'texte-masque').details.some(d => /Verset coupé/.test(d)));
  assert.ok(r.problems.find(x => x.code === 'contraste').details.some(d => /Texte pâle/.test(d)));
  assert.ok(r.states.length >= 2, 'au moins un état atteint en jouant');
  assert.ok(r.states.some(s => s.screen === 'Lecteur'));
  assert.deepEqual(r.info.screensMissing, ['Réglages']);
  assert.ok(readdirSync(join(root, 'shots')).filter(f => f.endsWith('.png')).length >= 2);
  // Deux écrans visibles l'un sur l'autre.
  writeFileSync(join(root, 'deux.html'), APP.replace('class="screen off"', 'class="screen"'));
  const two = await checkFile(join(root, 'deux.html'), { design: dir });
  assert.ok(two.problems.some(x => x.code === 'ecrans-actifs'));
  // Une page propre : rien.
  writeFileSync(join(root, 'ok.html'), '<!doctype html><meta name=viewport content="width=device-width"><body style="margin:0;font:16px sans-serif;color:#111;background:#fff"><h1 style="margin:16px">Bonjour</h1></body>');
  const ok = await checkFile(join(root, 'ok.html'), { design: dir });
  assert.deepEqual(ok.problems, []);
});

test('garde-fou : erreur JS, 404, texte d\'erreur → la critique Gemini est refusée sans appel ; voisins servis', { skip: noBrowser }, async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['gemini'] }));
  const src = mkdtempSync(join(tmpdir(), 'proto-'));
  writeFileSync(join(src, 'casse.html'), '<body><p id=t>Chargement</p><script src="manquant.js"></script><script>fetch("data/x.json").then(r => r.json()).then(j => { t.textContent = j.titre; }).catch(e => { t.textContent = "Erreur de chargement"; });</script></body>');
  try {
    const p = await propose(dir, 'Accueil mobile', { files: [join(src, 'casse.html')], capture: false });
    await assert.rejects(critiqueFile(dir, p.id), e => { assert.equal(e.kind, 'preflight'); assert.match(e.message, /manquant\.js/); assert.match(e.message, /Erreur de chargement|data\/x\.json/); return true; });
    assert.equal(f.calls.filter(c => c.step === 'critic').length, 0, 'aucun token dépensé');
    const meta = JSON.parse(readFileSync(join(p.dir, 'meta.json'), 'utf8'));
    assert.equal(meta.checks['claude-1'].ok, false);
    // Avec ses voisins (data/, script) le même prototype passe, et la critique part.
    mkdirSync(join(src, 'data'));
    writeFileSync(join(src, 'data', 'x.json'), '{"titre":"Bonjour"}');
    writeFileSync(join(src, 'manquant.js'), 'window.ok = 1;');
    const p2 = await propose(dir, 'Accueil mobile', { files: [join(src, 'casse.html')], capture: false });
    const r = await critiqueFile(dir, p2.id);
    assert.equal(r.file, 'claude-1.html');
    assert.equal(f.calls.filter(c => c.step === 'critic').length, 1);
    // --force passe outre.
    writeFileSync(join(dir, 'versions', p.id, 'meta.json'), JSON.stringify({ ...meta, checks: {} }));
    const forced = await critiqueFile(dir, p.id, undefined, { force: true });
    assert.equal(forced.file, 'claude-1.html');
    // CLI : getdesign check sort en code 1.
    const out = spawnSync(process.execPath, [CLI, 'check', p.id], { cwd: join(dir, '..'), encoding: 'utf8', env: { ...process.env, GETDESIGN_NO_OPEN: '1' } });
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.match(out.stdout, /bloquant/);
  } finally { await f.close(); }
});

test('captures : des images d\'animation identiques ne sont pas gardées', { skip: noBrowser }, async () => {
  const dir = tempDesign();
  const src = join(dir, 'fixe.html'); writeFileSync(src, '<h1>Rien ne bouge</h1>');
  const p = await propose(dir, 'Accueil', { files: [src] });
  assert.ok(existsSync(join(p.dir, 'claude-1.png')));
  assert.deepEqual(readdirSync(p.dir).filter(f => /\.t\d{4}\.jpg$/.test(f)), []);
});
