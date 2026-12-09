// Familles de design, bibliothèque partagée, goût appris par projet, signaux de banalité.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempDesign, samplePng } from './helpers.js';
import { listFamilies, findFamily, saveFamily, addToLibrary, promoteRef, useInProject, familyGuidance, libraryRefs, saveProposal, removeFromLibrary, libraryHome } from '../lib/library.js';
import { recordVerdict, tasteProfile, tasteForPrompt, favoredFamilies, explorationBrief, readJournal } from '../lib/taste.js';
import { slopSignals, parseCritique, retryBrief } from '../lib/critic.js';
import { addRef } from '../lib/importer.js';

test('familles : plusieurs types livrés, retrouvés par id, nom ou valeur libre ; les tiennes les complètent', () => {
  const fams = listFamilies();
  for (const id of ['minimal', 'editorial', 'brutaliste', 'chaleureux', 'premium-sombre', 'ludique', 'dense-technique', 'organique']) assert.ok(fams.some(f => f.id === id), id);
  for (const f of fams) { assert.match(f.body, /## Principes/); assert.match(f.body, /## Pièges/); assert.ok(f.resume); }
  assert.equal(findFamily('Éditorial').id, 'editorial');
  assert.equal(findFamily('premium sombre').id, 'premium-sombre');
  assert.equal(findFamily('autre : rétro-futuriste'), null);
  saveFamily({ name: 'Rétro-futuriste', resume: 'Chrome et néons des années 80', body: '## Principes\n- grilles en perspective\n\n## Pièges\n- néon partout' });
  const mine = findFamily('autre : rétro-futuriste');
  assert.equal(mine.id, 'retro-futuriste');
  assert.ok(listFamilies().find(f => f.id === 'retro-futuriste').custom);
});

test('bibliothèque : une référence du moodboard passe dans la famille, puis revient dans un autre projet', () => {
  const a = tempDesign();
  writeFileSync(join(a, 'moodboard', 'images', 'x.png'), samplePng());
  const ref = addRef(a, { title: 'Lecteur pleine page', image: 'images/x.png', screen: 'Lecteur', product: 'Readwise', patterns: ['Titre 56 px serif → hiérarchie → reprendre pour la sourate'] });
  assert.throws(() => promoteRef(a, ref.id, { family: 'inconnue' }), /Famille inconnue/);
  const lib = promoteRef(a, ref.id, { family: 'Éditorial' });
  assert.equal(lib.family, 'editorial');
  assert.ok(existsSync(join(libraryHome(), lib.image)));
  assert.equal(libraryRefs({ family: 'editorial', screen: 'lecteur' }).length, 1);
  assert.equal(libraryRefs({ family: 'brutaliste' }).length, 0);

  const b = tempDesign();
  const added = useInProject(b, { family: 'editorial' });
  assert.equal(added.length, 1);
  const moved = JSON.parse(readFileSync(join(b, 'moodboard', 'refs.json'), 'utf8')).refs[0];
  assert.equal(moved.verdict, 'keep');
  assert.deepEqual(moved.patterns, lib.patterns);
  assert.ok(existsSync(join(b, 'moodboard', moved.image)));
  assert.equal(useInProject(b, { family: 'editorial' }).length, 0, 'pas de doublon');

  // Garde-fous de la famille pour le rendu : règles + références validées + images.
  const g = familyGuidance('editorial', { screen: 'Lecteur' });
  assert.match(g.text, /Famille choisie : Éditorial/);
  assert.match(g.text, /pas un gabarit/);
  assert.match(g.text, /Lecteur pleine page/);
  assert.equal(g.images.length, 1);
  assert.deepEqual(familyGuidance('autre : inconnue'), { text: '', images: [] });
  removeFromLibrary(lib.id);
  assert.equal(libraryRefs({ family: 'editorial' }).length, 0);
});

test('bibliothèque : une proposition gardée y entre avec sa capture et sa lecture', () => {
  const dir = tempDesign();
  const vdir = join(dir, 'versions', 'v1');
  mkdirSync(vdir, { recursive: true });
  writeFileSync(join(vdir, 'gpt.html'), '<p>x</p>');
  writeFileSync(join(vdir, 'gpt.png'), samplePng());
  writeFileSync(join(vdir, 'meta.json'), JSON.stringify({ task: 'Accueil', readings: { gpt: { nom: 'Index dense', famille: 'dense-technique', these: 'tout voir', structure: { archetype: 'index' }, signature: 'chiffres tabulaires', palette: { '--color-bg': '#0B0B0D' } } }, feedback: { 'gpt.html': { verdict: 'keep', reason: 'enfin lisible' } } }));
  const r = saveProposal(dir, 'v1', 'gpt.html');
  assert.equal(r.family, 'dense-technique');
  assert.match(r.note, /enfin lisible/);
  assert.ok(r.patterns.some(p => /chiffres tabulaires/.test(p)));
  assert.equal(r.colors[0].hex, '#0B0B0D');
  assert.ok(r.image);
  removeFromLibrary(r.id);
});

test('goût : propre au projet, rangé par famille, dernier verdict gagnant, raisons dans taste.md', () => {
  const dir = tempDesign();
  const other = tempDesign();
  assert.equal(tasteForPrompt(dir), '', 'rien tant qu\'il n\'y a pas assez de verdicts');
  recordVerdict(dir, { version: 'v1', file: 'claude.html', verdict: 'keep', reason: 'la grande typo serif', family: 'Éditorial', provider: 'claude', reading: { nom: 'Revue', signature: 'lettrines' } });
  recordVerdict(dir, { version: 'v1', file: 'gpt.html', verdict: 'reject', reason: 'trop de cartes', family: 'minimal' });
  recordVerdict(dir, { version: 'v1', file: 'gemini.html', verdict: 'keep', reason: 'ok', family: 'minimal' });
  recordVerdict(dir, { version: 'v1', file: 'gemini.html', verdict: 'reject', reason: 'finalement fade', family: 'minimal' });
  assert.equal(readJournal(dir).events.length, 3, 'un verdict par fichier');
  const p = tasteProfile(dir);
  assert.deepEqual(p.families.map(g => [g.family, g.keep, g.reject]), [['editorial', 1, 0], ['minimal', 0, 2]]);
  const md = readFileSync(join(dir, 'taste.md'), 'utf8');
  assert.match(md, /## Éditorial · 1 gardée, 0 rejetée/);
  assert.match(md, /la grande typo serif · signature : lettrines/);
  assert.match(md, /Ce qui a été refusé :\n- trop de cartes\n- finalement fade/);
  assert.match(md, /Pas encore exploré\n\n.*Brutaliste/);
  // Le goût est indicatif et par famille.
  const t = tasteForPrompt(dir);
  assert.match(t, /indicatif/);
  assert.match(t, /### Minimal[\s\S]*Refusé : trop de cartes/);
  assert.match(t, /ne t'en sers pas pour copier/);
  assert.deepEqual(favoredFamilies(dir), ['editorial']);
  // Un autre projet ne voit rien.
  assert.equal(tasteProfile(other).count, 0);
  // La piste d'exploration évite les familles favorisées et celles déjà prises.
  const ex = explorationBrief(dir, ['brutaliste']);
  assert.match(ex, /piste d'exploration/);
  assert.match(ex, /autre que : Éditorial, Brutaliste/);
  // Retirer le verdict le retire du goût.
  recordVerdict(dir, { version: 'v1', file: 'claude.html', verdict: '' });
  assert.equal(readJournal(dir).events.length, 2);
});

test('signaux de banalité : clichés repérés, une proposition singulière passe', () => {
  const slop = `<!doctype html><head><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700" rel="stylesheet"><style>
    body{font-family:'Inter',sans-serif}.hero{text-align:center;background:linear-gradient(135deg,#6366f1,#8b5cf6)}
    .grid{display:grid;grid-template-columns:repeat(3,1fr)}.c{transition:all .2s}</style></head>
    <body><section class="hero"><h1>Boost your productivity 🚀</h1><p>Unlock seamless workflows ✨ 💡</p></section></body>`;
  const s = slopSignals(slop);
  assert.ok(s.some(x => /Typo par défaut/.test(x)), s.join('\n'));
  assert.ok(s.some(x => /Dégradé violet/.test(x)));
  assert.ok(s.some(x => /Emoji/.test(x)));
  assert.ok(s.some(x => /Formules creuses.*boost/.test(x)));
  assert.ok(s.some(x => /Hero centré/.test(x)));
  assert.ok(s.some(x => /prefers-reduced-motion/.test(x)));
  const good = `<!doctype html><head><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz@9..144&family=IBM+Plex+Mono" rel="stylesheet"><style>
    :root{--color-bg:#F3EEE6;--color-fg:#1B1A17}body{font-family:'Fraunces',serif;background:var(--color-bg)}
    .n{font-family:'IBM Plex Mono',monospace;transition:color .2s}@media (prefers-reduced-motion:reduce){*{transition:none}}</style></head>
    <body><h1>Al-Fatiha</h1><p class="n">7 versets · Mishary Alafasy</p></body>`;
  assert.deepEqual(slopSignals(good), []);
});

test('critique : JSON lu (même commenté), consigne de reprise qui garde la lecture', () => {
  const c = parseCritique('```json\n{ "banal": 12, // trop\n "signes": ["hero : gabarit"], "ce_qui_est_propre": "la liste", "correctif": "assumer" }\n```');
  assert.equal(c.banal, 10);
  assert.equal(parseCritique('pas de json'), null);
  const r = retryBrief({ ...c, signals: ['Dégradé violet'] });
  assert.match(r, /hero : gabarit[\s\S]*Dégradé violet/);
  assert.match(r, /PLUS elle-même, pas plus sage/);
});
