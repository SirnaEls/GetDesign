// Recherche : écrans du parcours, audit du moodboard, images de contenu, contexte envoyé aux modèles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { screensOf, auditResearch, addAsset, removeAsset, isHomepage } from '../lib/research.js';
import { buildContext, moodboardImages, tokensAreTemplate } from '../lib/context.js';
import { writeRefs, updateRef } from '../lib/importer.js';
import { tempDesign, samplePng, serve } from './helpers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'getdesign.js');
const run = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });

// Parcours tel qu'écrit sur un vrai projet (PWA d'écoute).
const PARCOURS = `# Parcours
## Parcours 1 : Choisir un récitateur et lancer une sourate
- Étapes :
  1. Accueil (\`screen-home\`) : grille de récitateurs, choix visuel rapide.
  2. Écran récitateur (\`screen-reciter\`) : bandeau photo/nom, liste des sourates.
  3. Lecteur (\`player\`) : lecture lancée, contrôles.
## Parcours 2 : Favoris
  1. Navigation basse → onglet Favoris (\`screen-favoris\`).
  2. Liste des sourates favorites, ou état vide si aucune.
`;

test('écrans : étapes du parcours qui portent un identifiant, ou liste de la config', () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'parcours.md'), PARCOURS);
  assert.deepEqual(screensOf(dir).map(s => s.name), ['Accueil', 'Écran récitateur', 'Lecteur', 'Navigation basse → onglet Favoris']);
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ screens: ['Accueil', 'Lecteur'] }));
  assert.deepEqual(screensOf(dir).map(s => s.name), ['Accueil', 'Lecteur']);
});

test('audit : un moodboard de pages d\'accueil sans patterns est refusé, un moodboard d\'écrans passe', () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'parcours.md'), PARCOURS);
  writeFileSync(join(dir, 'brief.md'), 'Grille de récitateurs avec photo.');
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ screens: ['Accueil', 'Lecteur'], research: { minPerScreen: 2, minProducts: 3 } }));
  // Ce qu'on avait sur le premier vrai projet : surtout des homepages.
  writeRefs(dir, { refs: [
    { id: 'a', title: 'Linear', url: 'https://linear.app/', keep: 'fond noir' },
    { id: 'b', title: 'Raycast', url: 'https://www.raycast.com/', keep: 'titre géant' },
    { id: 'c', title: 'Overcast', url: 'https://overcast.fm/', keep: 'un accent' },
    { id: 'd', title: 'Minimal player', url: 'https://dribbble.com/shots/1-x', keep: 'photo ronde' },
  ] });
  let a = auditResearch(dir);
  assert.equal(a.ok, false);
  const all = a.issues.join('\n');
  assert.match(all, /Écran « Accueil » : 0 référence/);
  assert.match(all, /3 références sur 4 sont des pages d'accueil/);
  assert.match(all, /0 app d'origine/);
  assert.match(all, /sans pattern extrait/);
  assert.match(all, /mouvement/);
  assert.match(all, /design\/assets\/ est vide/);
  assert.ok(isHomepage({ url: 'https://linear.app/' }) && !isHomepage({ url: 'https://dribbble.com/shots/1' }) && !isHomepage({ url: 'https://x.app/', kind: 'screen' }));

  // Le même projet après une vraie recherche : des écrans d'apps comparables, avec patterns.
  const P = 'Rangée de portraits 72 px, nom 13 px dessous → on reconnaît une voix avant de lire → grille 3 colonnes de récitateurs';
  writeRefs(dir, { refs: [
    { id: '1', title: 'Pocket Casts home', kind: 'screen', screen: 'Accueil', product: 'Pocket Casts', verdict: 'keep', patterns: [P] },
    { id: '2', title: 'Libby shelf', kind: 'screen', screen: 'accueil', product: 'Libby', verdict: 'keep', patterns: [P] },
    { id: '3', title: 'Endel player', kind: 'screen', screen: 'Lecteur', product: 'Endel', verdict: 'keep', patterns: [P] },
    { id: '4', title: 'Overcast player', kind: 'screen', screen: 'lecteur', product: 'Overcast', verdict: 'keep', patterns: [P] },
    { id: '5', title: 'Lecture qui démarre', kind: 'motion', product: 'Endel', verdict: 'keep', patterns: ['Le bouton se transforme en onde en 240 ms'] },
    { id: '6', title: 'Quran app kitsch', kind: 'screen', screen: 'Accueil', product: 'X', verdict: 'avoid', avoid: 'dorures' },
  ] });
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'assets', 'assets.json'), JSON.stringify({ assets: [{ id: 'm', file: 'm.jpg', role: 'photo récitateur' }] }));
  writeFileSync(join(dir, 'concept.md'), '# Concept\n\n## L\'idée en une phrase\nUne voix dans une pièce silencieuse.\n\n## Le moment signature\nLe premier son : la page s\'éteint autour du nom.\n');
  const O = 'Titre 180 px interligne 0.85 → le silence devient forme → nom de sourate monumental';
  const d0 = JSON.parse(readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8'));
  writeRefs(dir, { refs: [...d0.refs, ...[1, 2, 3, 4].map(n => ({ id: 'o' + n, title: 'Studio ' + n, kind: 'site', product: 'Studio ' + n, verdict: 'keep', circle: 'hors-categorie', patterns: [O] }))] });
  a = auditResearch(dir);
  assert.deepEqual(a.issues, [], a.issues.join('\n'));
  assert.ok(a.ok);
  assert.deepEqual(a.screens.map(s => s.refs), [2, 2]);
});

test('contexte : références brutes par écran, contre-exemples à part, synthèse présentée comme une lecture, tokens provisoires', () => {
  const dir = tempDesign();
  writeRefs(dir, { refs: [
    { id: '1', title: 'Pocket Casts home', kind: 'screen', screen: 'Accueil', product: 'Pocket Casts', verdict: 'keep', patterns: ['Portraits 72 px'], image: 'images/1.png' },
    { id: '2', title: 'Kitsch', kind: 'screen', screen: 'Accueil', verdict: 'avoid', avoid: 'dorures', image: 'images/2.png' },
    { id: '3', title: 'Endel player', kind: 'screen', screen: 'Lecteur', verdict: 'keep', keep: 'onde', image: 'images/3.png' },
  ] });
  for (const n of [1, 2, 3]) writeFileSync(join(dir, 'moodboard', 'images', `${n}.png`), samplePng());
  writeFileSync(join(dir, 'moodboard', 'analysis.md'), 'Noir et un accent.');
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'assets', 'assets.json'), JSON.stringify({ assets: [{ id: 'm', file: 'mishary.jpg', role: 'photo récitateur : Mishary Alafasy' }] }));
  const c = buildContext(dir, { tokensMode: 'open' });
  assert.match(c, /### Écran : Accueil\n\n- \*\*Pocket Casts home\*\* · Pocket Casts/);
  assert.match(c, /· Pattern : Portraits 72 px/);
  assert.match(c, /## Contre-exemples[\s\S]*Kitsch/);
  assert.doesNotMatch(c.split('## Contre-exemples')[0], /Kitsch/);
  assert.match(c, /Synthèse du moodboard \(une lecture possible, pas une consigne\)/);
  assert.match(c, /`\/design\/assets\/mishary\.jpg` : photo récitateur : Mishary Alafasy/);
  assert.match(c, /Tokens \(PROVISOIRES/);
  // Images : jamais les contre-exemples, l'écran demandé d'abord, légendées avec ce qu'on retient.
  const imgs = moodboardImages(dir, { task: 'Écran Lecteur, mobile' });
  assert.equal(imgs.length, 2);
  assert.match(imgs[0].label, /Endel player, écran Lecteur\. À retenir : onde/);
  assert.ok(imgs.every(i => !/Kitsch/.test(i.label)));
});

test('tokens du modèle par défaut détectés', () => {
  const dir = tempDesign();
  assert.equal(tokensAreTemplate(dir), false);
  copyFileSync(join(ROOT, 'template', 'design', 'tokens.json'), join(dir, 'tokens.json'));
  assert.equal(tokensAreTemplate(dir), true);
});

test('assets : image locale ou distante rangée dans design/assets avec son rôle', async () => {
  const dir = tempDesign();
  const src = join(dir, '..', 'photo.png'); writeFileSync(src, samplePng());
  await assert.rejects(addAsset(dir, src, {}), /--role/);
  const a = await addAsset(dir, src, { role: 'photo récitateur : Mishary Alafasy', credit: 'Wikimedia' });
  assert.equal(a.file, 'photo-recitateur-mishary-alafasy.png');
  assert.ok(existsSync(join(dir, 'assets', a.file)));
  const srv = await serve((req, e, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(samplePng()); });
  try {
    const b = await addAsset(dir, `${srv.url}/x.png`, { role: 'photo récitateur : Mishary Alafasy' });
    assert.equal(b.file, 'photo-recitateur-mishary-alafasy-2.png');
    assert.equal(b.url, `${srv.url}/x.png`);
  } finally { await srv.close(); }
  removeAsset(dir, a.id);
  assert.ok(!existsSync(join(dir, 'assets', a.file)));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'assets', 'assets.json'), 'utf8')).assets.map(x => x.id), ['photo-recitateur-mishary-alafasy-2']);
});

test('CLI : refs set avec type, écran, app, verdict et patterns ; research ; assets', () => {
  const dir = tempDesign();
  const root = join(dir, '..');
  writeRefs(dir, { refs: [{ id: 'mx1', title: 'Pocket Casts' }] });
  let r = run(root, 'refs', 'set', 'mx1', '--kind', 'screen', '--screen', 'Lecteur', '--product', 'Pocket Casts', '--verdict', 'keep', '--pattern', 'Pochette 280 px', '--pattern', 'Scrub 2 px');
  assert.equal(r.status, 0, r.stderr);
  const ref = JSON.parse(readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8')).refs[0];
  assert.deepEqual([ref.kind, ref.screen, ref.product, ref.verdict, ref.patterns], ['screen', 'Lecteur', 'Pocket Casts', 'keep', ['Pochette 280 px', 'Scrub 2 px']]);
  updateRef(dir, 'mx1', { addPatterns: ['Troisième'] });
  assert.equal(JSON.parse(readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8')).refs[0].patterns.length, 3);
  r = run(root, 'refs');
  assert.match(r.stdout, /mx1 {2}Pocket Casts {2}— screen · écran Lecteur · Pocket Casts/);
  r = run(root, 'refs', 'set', 'mx1', '--kind', 'homepage');
  assert.equal(r.status, 1); assert.match(r.stderr, /Type inconnu : homepage/);
  r = run(root, 'research');
  assert.equal(r.status, 1); assert.match(r.stdout, /À corriger/);
  r = run(root, 'assets');
  assert.match(r.stdout, /Aucune image de contenu/);
  r = run(root, 'compare', 'x', '--no-diverge', '--bogus');
  assert.equal(r.status, 1); assert.match(r.stderr, /Option inconnue.*--bogus.*--no-diverge/);
});

test('verdict : une ancienne référence qui n\'a qu\'un « à éviter » est un contre-exemple', async () => {
  const { verdictOf } = await import('../lib/context.js');
  assert.equal(verdictOf({ avoid: 'dégradé violet' }), 'avoid');
  assert.equal(verdictOf({ avoid: 'x', keep: 'y' }), 'keep');
  assert.equal(verdictOf({ verdict: 'avoid', keep: 'y' }), 'avoid');
  const dir = tempDesign();
  writeRefs(dir, { refs: [{ id: '1', title: 'Apple Podcasts', avoid: 'dégradé violet', image: 'images/1.png' }] });
  writeFileSync(join(dir, 'moodboard', 'images', '1.png'), samplePng());
  assert.equal(moodboardImages(dir).length, 0);
  assert.match(buildContext(dir), /## Contre-exemples[\s\S]*Apple Podcasts/);
});
