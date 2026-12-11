// Atelier : rendus de Claude Code enregistrés (propose), critique face aux références de niveau, passes de finition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { propose, critiqueFile, polish } from '../lib/craft.js';
import { levelRefs, listVersions } from '../lib/context.js';
import { belowBar, polishFeedback, parseCritique } from '../lib/critic.js';
import { tempDesign, samplePng } from './helpers.js';
import { fakeApis } from './fake-apis.js';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');

function withRefs(dir) {
  mkdirSync(join(dir, 'moodboard'), { recursive: true });
  for (const n of ['cat', 'hors', 'dom', 'evite']) writeFileSync(join(dir, 'moodboard', `${n}.png`), samplePng());
  writeFileSync(join(dir, 'moodboard', 'refs.json'), JSON.stringify({ refs: [
    { id: '1', title: 'Concurrent', image: 'cat.png', circle: 'categorie', kind: 'screen' },
    { id: '2', title: 'Erased Tapes', image: 'hors.png', circle: 'hors-categorie', kind: 'site', verdict: 'keep' },
    { id: '3', title: 'Endel', image: 'dom.png', circle: 'domaine', kind: 'screen' },
    { id: '4', title: 'À éviter', image: 'evite.png', circle: 'hors-categorie', verdict: 'avoid' },
  ] }));
}

test('niveau : références hors catégorie d\'abord, jamais les « à éviter »', () => {
  const dir = tempDesign();
  withRefs(dir);
  const r = levelRefs(dir);
  assert.deepEqual(r.map(x => x.label.split(' (')[0]), ['Erased Tapes', 'Endel', 'Concurrent']);
  assert.ok(r.every(x => x.data && x.path.endsWith('.png')));
  assert.equal(levelRefs(dir, { max: 1 }).length, 1);
});

test('seuil : sous les références = pas au niveau ; correctifs en retour d\'itération', () => {
  assert.equal(belowBar({ banal: 2, premium: 8, niveau_vs_refs: 5 }), true);
  assert.equal(belowBar({ banal: 2, premium: 8, niveau_vs_refs: 8 }), false);
  assert.equal(belowBar({ banal: 2, premium: 8 }), false);
  const fb = polishFeedback({ correctif: 'titres plus grands', ecart_avec_refs: ['aucune matière'], ce_qui_est_propre: 'la liste' });
  assert.match(fb, /titres plus grands/); assert.match(fb, /aucune matière/); assert.match(fb, /À préserver absolument : la liste/);
  assert.equal(parseCritique('```json\n{"banal":2,"niveau_vs_refs":14}\n```').niveau_vs_refs, 10);
});

test('propose : rendus de Claude Code rangés en version du Studio, sans appel API', async () => {
  const dir = tempDesign();
  const a = join(dir, 'a.html'), b = join(dir, 'b.html'), lec = join(dir, 'l.json');
  writeFileSync(a, '<p>a</p>'); writeFileSync(b, '<p>b</p>'); writeFileSync(lec, JSON.stringify({ nom: 'Rahl', famille: 'editorial' }));
  const r = await propose(dir, 'Accueil mobile', { files: [a, b], screen: 'Accueil', reading: lec, capture: false });
  assert.deepEqual(r.files, ['claude-1.html', 'claude-2.html']);
  const v = listVersions(dir).find(x => x.id === r.id);
  assert.equal(v.mode, 'craft'); assert.equal(v.screen, 'Accueil'); assert.equal(v.readings['claude-1'].nom, 'Rahl');
  assert.deepEqual(v.frames, []);
  assert.equal(readFileSync(join(r.dir, 'claude-2.html'), 'utf8'), '<p>b</p>');
  await assert.rejects(propose(dir, 'x', { files: [] }), /au moins un fichier/);
  await assert.rejects(propose(dir, 'x', { files: ['/nope.html'] }), /introuvable/);
  // CLI : --file répétable.
  const out = spawnSync(process.execPath, [CLI, 'propose', 'Recherche', '--file', a, '--file', b, '--by', 'claude', '--no-capture'], { cwd: join(dir, '..'), encoding: 'utf8', env: { ...process.env, GETDESIGN_NO_OPEN: '1' } });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /claude-1\.html, claude-2\.html/);
  const refs = spawnSync(process.execPath, [CLI, 'critique', '--refs'], { cwd: join(dir, '..'), encoding: 'utf8' });
  assert.match(refs.stdout, /Aucune image de référence/);
});

test('critique : le rendu est jugé à côté des références de niveau, note rangée dans meta', async () => {
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['gemini'] }));
  withRefs(dir);
  const src = join(dir, 'v1.html'); writeFileSync(src, '<p>gemini rendu</p>');
  try {
    const p = await propose(dir, 'Accueil mobile', { files: [src], capture: false });
    const r = await critiqueFile(dir, p.id);
    assert.equal(r.file, 'claude-1.html');
    const call = f.calls.at(-1);
    assert.equal(call.step, 'critic');
    assert.match(call.prompt, /Références de niveau/); assert.match(call.prompt, /Erased Tapes/);
    const meta = JSON.parse(readFileSync(join(p.dir, 'meta.json'), 'utf8'));
    assert.equal(meta.critic['claude-1'].banal, 1);
    assert.deepEqual(meta.critic['claude-1'].domainesFaibles, ['typographie'], 'domaines faibles gardés pour choisir le savoir-faire');
    assert.deepEqual(meta.critiqueLog.at(-1).domaines, ['typographie']);
  } finally { await f.close(); }
});

test('polish : critique → itération jusqu\'à passer la barre, puis s\'arrête', async () => {
  const dir = tempDesign();
  const src = join(dir, 'v1.html'); writeFileSync(src, '<p>v1</p>');
  const p = await propose(dir, 'Accueil', { files: [src], capture: false });
  const notes = [4, 6, 8];
  const seen = [];
  const critique = async (d, id, file) => {
    const f = file || 'claude-1.html';
    const niveau = notes[seen.length];
    seen.push(f);
    return { file: f, critique: { banal: 2, premium: 8, niveau_vs_refs: niveau, correctif: `passe ${seen.length}` }, below: belowBar({ banal: 2, premium: 8, niveau_vs_refs: niveau }) };
  };
  const steps = [];
  const step = async (d, id, { from, feedback }) => { steps.push([from, feedback]); return { file: `v${steps.length + 1}.html` }; };
  const r = await polish(dir, p.id, { passes: 4, critique, step });
  assert.equal(r.done, true);
  assert.deepEqual(seen, ['claude-1.html', 'v2.html', 'v3.html']);
  assert.equal(steps.length, 2);
  assert.match(steps[0][1], /passe 1/);
  assert.equal(r.file, 'v3.html');
  // Plafond de passes : jamais au niveau → s'arrête après N itérations et le dit.
  seen.length = 0; steps.length = 0; notes.splice(0, 3, 3, 3, 3);
  const r2 = await polish(dir, p.id, { passes: 2, critique, step });
  assert.equal(r2.done, false); assert.equal(steps.length, 2); assert.equal(r2.history.length, 3);
  assert.ok(!existsSync(join(p.dir, 'v2.html'))); // les étapes simulées n'écrivent rien
});

test('itération sur un rendu d\'atelier sans --from ; critique avec règles et corrections déjà demandées', async () => {
  const { iterate } = await import('../lib/iterate.js');
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['gemini'] }));
  writeFileSync(join(dir, 'rules.md'), '# Règles\n- Portraits circulaires obligatoires.\n');
  const src = join(dir, 'v1.html'); writeFileSync(src, '<p>gemini v1</p>');
  try {
    const p = await propose(dir, 'Accueil', { files: [src], capture: false });
    const v2 = join(dir, 'v2.html'); writeFileSync(v2, '<p>gemini v2</p>');
    const r = await iterate(dir, p.id, { feedback: 'passe 1', file: v2, capture: false, sansRecherche: 'test' });
    assert.deepEqual([r.file, r.from], ['v2.html', 'claude-1.html']);
    await critiqueFile(dir, p.id, 'claude-1');
    await critiqueFile(dir, p.id);
    const prompt = f.calls.at(-1).prompt;
    assert.match(prompt, /Portraits circulaires/);
    assert.match(prompt, /Corrections déjà demandées[\s\S]*assumer la liste/);
  } finally { await f.close(); }
});

test('Gemini explore une alternative à la direction d\'atelier du même écran (1 direction par défaut)', async () => {
  const { compare } = await import('../lib/compare.js');
  const f = await fakeApis();
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ providers: ['gemini'] }));
  const src = join(dir, 'v1.html'); writeFileSync(src, '<p>atelier</p>');
  const lec = join(dir, 'l.json'); writeFileSync(lec, JSON.stringify({ nom: 'Rahl', famille: 'editorial', these: 'le mot seul' }));
  try {
    const p = await propose(dir, 'Accueil', { files: [src], screen: 'Accueil', reading: lec, capture: false });
    const { meta } = await compare(dir, 'Accueil mobile', { screen: 'Accueil', capture: false, judge: false, critic: false });
    assert.equal(meta.order.length, 1);
    assert.equal(meta.alternativeTo, p.id);
    assert.match(f.calls.find(c => c.step === 'reading').prompt, /Rahl/);
  } finally { await f.close(); }
});
