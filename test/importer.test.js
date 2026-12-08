// Tests de l'import de références (serveur local, aucun accès à internet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseMeta, closedPlatform, guessSource, importUrl, importFile, findBrowser, readRefs } from '../lib/importer.js';
import { decodePng } from '../lib/png.js';
import { dominantColors, svgColors } from '../lib/palette.js';
import { buildContext } from '../lib/context.js';
import { serve, samplePng, tempDesign } from './helpers.js';

let site;
const PAGE = url => `<!doctype html><html><head>
  <meta charset="utf-8"><title>Titre balise</title>
  <meta property="og:title" content="Atelier &amp; Co — Studio">
  <meta property="og:description" content="Un studio de design.">
  <meta property="og:image" content="/og.png">
  <meta name="theme-color" content="#ff5c00">
  <meta property="og:site_name" content="Atelier">
</head><body><h1 style="background:#ff5c00">Bonjour</h1></body></html>`;
before(async () => {
  site = await serve((req, e, res) => {
    if (req.url === '/og.png' || req.url === '/direct.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(samplePng()); }
    if (req.url === '/page') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(PAGE()); }
    if (req.url === '/noimg') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html><head><title>Sans image</title></head></html>'); }
    if (req.url === '/forbidden') { res.writeHead(403); return res.end('no'); }
    res.writeHead(404); res.end();
  });
});
after(() => site.close());

test('PNG : décodage correct pour les 5 filtres', () => {
  for (const f of [0, 1, 2, 3, 4]) {
    const { width, height, data } = decodePng(samplePng(f));
    assert.equal(width, 40); assert.equal(height, 40);
    assert.deepEqual([...data.subarray(0, 4)], [244, 240, 232, 255], `filtre ${f}`);
    assert.deepEqual([...data.subarray((39 * 40 + 39) * 4, (39 * 40 + 39) * 4 + 4)], [255, 92, 0, 255], `filtre ${f}`);
  }
});

test('couleurs dominantes : surfaces triées et accent vif conservé', () => {
  const px = decodePng(samplePng()).data;
  assert.deepEqual(dominantColors(px), [{ hex: '#F4F0E8', share: 70 }, { hex: '#18161A', share: 25 }, { hex: '#FF5C00', share: 5 }]);
  // Liste courte : l'accent vif remplace la dernière surface plutôt que de disparaître
  assert.deepEqual(dominantColors(px, { max: 2 }), [{ hex: '#F4F0E8', share: 70 }, { hex: '#FF5C00', share: 5, accent: true }]);
  assert.deepEqual(svgColors('<svg><rect fill="#fff"/><path fill="#FF5C00" stroke="#ff5c00"/></svg>').map(c => c.hex), ['#FF5C00', '#FFFFFF']);
});

test('métadonnées : og:title, image absolue, theme-color, entités', () => {
  const m = parseMeta(PAGE(), 'https://atelier.co/fr/page');
  assert.equal(m.title, 'Atelier & Co — Studio');
  assert.equal(m.image, 'https://atelier.co/og.png');
  assert.equal(m.themeColor, '#FF5C00');
  assert.equal(m.siteName, 'Atelier');
  assert.equal(parseMeta('<title> Seul \n titre </title>', 'https://x.io').title, 'Seul titre');
  assert.equal(parseMeta(`<meta content='https://cdn.x/i.jpg' name='twitter:image'>`, 'https://x.io').image, 'https://cdn.x/i.jpg');
});

test('plateformes : Pinterest, Instagram et X restent en import manuel', () => {
  for (const u of ['https://www.pinterest.fr/pin/1/', 'https://pin.it/abc', 'https://www.instagram.com/p/x/', 'https://x.com/a/status/1', 'https://twitter.com/a']) assert.ok(closedPlatform(u), u);
  for (const u of ['https://dribbble.com/shots/1', 'https://www.behance.net/gallery/1', 'https://mobbin.com/x', 'https://godly.website', 'https://xavier.com']) assert.equal(closedPlatform(u), null, u);
  assert.equal(guessSource('https://www.behance.net/gallery/1'), 'behance');
  assert.equal(guessSource('https://x.com/a'), 'x');
  assert.equal(guessSource('https://linear.app'), 'linear.app');
});

test('import d\'une page : image de partage, titre, couleurs rangés dans le moodboard', async () => {
  const dir = tempDesign();
  const { ref, warnings } = await importUrl(dir, `${site.url}/page`, { capture: false, tags: ['landing'] });
  assert.deepEqual(warnings, []);
  assert.equal(ref.title, 'Atelier & Co — Studio');
  assert.equal(ref.via, 'og:image');
  assert.equal(ref.description, 'Un studio de design.');
  assert.equal(ref.themeColor, '#FF5C00');
  assert.match(ref.image, /^images\/\w+\.png$/);
  assert.ok(existsSync(join(dir, 'moodboard', ref.image)));
  assert.equal(ref.colors[0].hex, '#F4F0E8');
  assert.ok(ref.colors.some(c => c.hex === '#FF5C00'));
  assert.deepEqual(ref.tags, ['landing']);
  assert.equal(readRefs(dir).refs[0].id, ref.id);
  // Le contexte envoyé aux modèles mentionne les couleurs
  assert.match(buildContext(dir), /Couleurs mesurées : #F4F0E8 70 %/);
  // Doublon
  const again = await importUrl(dir, `${site.url}/page/`, { capture: false });
  assert.equal(again.duplicate, true); assert.equal(readRefs(dir).refs.length, 1);
});

test('import d\'une image directe', async () => {
  const dir = tempDesign();
  const { ref } = await importUrl(dir, `${site.url}/direct.png`, { capture: false });
  assert.equal(ref.via, 'image'); assert.match(ref.image, /\.png$/); assert.equal(ref.colors.length, 3);
});

test('page sans image : référence gardée avec un avertissement', async () => {
  const dir = tempDesign();
  const { ref, warnings } = await importUrl(dir, `${site.url}/noimg`, { capture: false });
  assert.equal(ref.title, 'Sans image'); assert.equal(ref.image, undefined);
  assert.match(warnings.join(), /capture/);
});

test('erreurs : site qui bloque, lien invalide, plateforme fermée', async () => {
  const dir = tempDesign();
  await assert.rejects(importUrl(dir, `${site.url}/forbidden`, { capture: false }), e => e.kind === 'blocked' && /capture/.test(e.message));
  await assert.rejects(importUrl(dir, 'pas une url'), e => e.kind === 'invalid');
  await assert.rejects(importUrl(dir, 'file:///etc/passwd'), e => e.kind === 'invalid');
  await assert.rejects(importUrl(dir, 'https://www.pinterest.com/pin/1/'), e => e.kind === 'closed' && /getdesign import capture\.png --url/.test(e.message));
  assert.equal(readRefs(dir).refs.length, 0);
});

test('import d\'une capture locale avec son lien Pinterest', () => {
  const dir = tempDesign();
  const f = join(tmpdir(), 'capture-test.png'); writeFileSync(f, samplePng());
  const { ref } = importFile(dir, f, { url: 'https://www.pinterest.com/pin/42/' });
  assert.equal(ref.source, 'pinterest'); assert.equal(ref.title, 'capture-test');
  assert.equal(ref.colors[0].hex, '#F4F0E8');
  assert.deepEqual(readFileSync(join(dir, 'moodboard', ref.image)), samplePng());
  assert.throws(() => importFile(dir, join(tmpdir(), 'nope.png')), /introuvable/);
  const txt = join(tmpdir(), 'pas-image.png'); writeFileSync(txt, 'bonjour');
  assert.throws(() => importFile(dir, txt), /Format non pris en charge/);
});

test('capture d\'écran d\'un site (si un navigateur est installé)', { skip: !findBrowser() && 'aucun navigateur Chrome/Chromium' }, async () => {
  const dir = tempDesign();
  const { ref, warnings } = await importUrl(dir, `${site.url}/page`, { capture: true });
  assert.deepEqual(warnings, []);
  assert.equal(ref.via, 'capture');
  const { width } = decodePng(readFileSync(join(dir, 'moodboard', ref.image)));
  assert.equal(width, 1440);
  assert.ok(ref.colors.some(c => c.hex.startsWith('#FF5')), JSON.stringify(ref.colors));
});
