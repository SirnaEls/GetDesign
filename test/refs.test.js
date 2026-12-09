// Tests des frictions vues en usage réel : espaces insécables, édition et retrait de références,
// commande refs, aide par commande, Studio sur un port déjà pris.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cleanText, parseMeta, addRef, updateRef, removeRef, readRefs, findRef } from '../lib/importer.js';
import { startServer } from '../lib/server.js';
import { realpathSync } from 'node:fs';
import { tempDesign, samplePng } from './helpers.js';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');
const cli = (cwd, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: { ...process.env, GETDESIGN_NO_OPEN: '1' } });

test('espaces insécables et caractères invisibles normalisés', () => {
  assert.equal(cleanText('Apple Music – Web​ Player'), 'Apple Music – Web Player');
  assert.equal(cleanText(' garder ça \n  et ça ', { multiline: true }), 'garder ça\net ça');
  const meta = parseMeta('<head><meta property="og:title" content="Apple&nbsp;Music Web"><meta name="description" content="Listen to"></head>', 'https://music.apple.com');
  assert.equal(meta.title, 'Apple Music Web');
  assert.equal(meta.description, 'Listen to');
});

test('addRef nettoie les champs texte et les tags', () => {
  const dir = tempDesign();
  const r = addRef(dir, { url: 'https://x.com/a', title: 'A B', keep: 'x y', tags: [' a b ', ''] });
  assert.equal(r.title, 'A B');
  assert.equal(r.keep, 'x y');
  assert.deepEqual(r.tags, ['a b']);
});

test('updateRef / removeRef : début d\'id, image supprimée, erreurs claires', () => {
  const dir = tempDesign();
  writeFileSync(join(dir, 'moodboard', 'images', 'abc123.png'), samplePng());
  addRef(dir, { id: 'abc123', title: 'Un', image: 'images/abc123.png' });
  addRef(dir, { id: 'abd999', title: 'Deux' });
  const u = updateRef(dir, 'abc', { keep: 'grande typo', avoid: 'trop de vert', tags: ['player'] });
  assert.equal(u.id, 'abc123');
  assert.equal(readRefs(dir).refs.find(r => r.id === 'abc123').keep, 'grande typo');
  assert.throws(() => findRef(readRefs(dir).refs, 'ab'), /ambigu/);
  assert.throws(() => updateRef(dir, 'zzz', { keep: 'x' }), /introuvable/);
  assert.throws(() => updateRef(dir, 'abc124', { keep: 'x' }), /Tu voulais dire abc123 \(Un\)/);
  removeRef(dir, 'abc123');
  assert.equal(existsSync(join(dir, 'moodboard', 'images', 'abc123.png')), false);
  assert.deepEqual(readRefs(dir).refs.map(r => r.id), ['abd999']);
});

test('removeRef ne supprime jamais un fichier hors de moodboard/images', () => {
  const dir = tempDesign();
  addRef(dir, { id: 'evil', image: '../rules.md' });
  removeRef(dir, 'evil');
  assert.equal(existsSync(join(dir, 'rules.md')), true);
});

test('CLI : refs, refs set, refs remove', () => {
  const dir = tempDesign();
  const app = dirname(dir);
  addRef(dir, { id: 'mx1', title: 'Linear', url: 'https://linear.app' });
  let r = cli(app, 'refs');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /mx1 {2}Linear {2}\(patterns à extraire\)/);
  r = cli(app, 'refs', 'set', 'mx1', '--keep', 'typo serrée', '--avoid', 'violet', '--tags', 'minimal,sombre');
  assert.equal(r.status, 0, r.stderr);
  const ref = JSON.parse(readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8')).refs[0];
  assert.deepEqual([ref.keep, ref.avoid, ref.tags], ['typo serrée', 'violet', ['minimal', 'sombre']]);
  r = cli(app, 'refs', 'set', 'mx1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Rien à modifier/);
  r = cli(app, 'refs', 'remove', 'mx1');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readRefs(dir).refs.length, 0);
});

test('CLI : --help sur une commande affiche l\'aide, commande inconnue = erreur', () => {
  const dir = tempDesign();
  let r = cli(dirname(dir), 'import', '--help');
  assert.equal(r.status, 0);
  assert.match(r.stdout, /getdesign import <url\|fichier>/);
  r = cli(dirname(dir), 'studoi');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Commande inconnue : studoi/);
});

test('Studio : port pris par une autre app → port suivant ; déjà lancé pour ce dossier → réutilisé', async () => {
  process.env.GETDESIGN_NO_OPEN = '1';
  const other = createServer((_, res) => res.end('autre app'));
  await new Promise(ok => other.listen(0, '127.0.0.1', ok));
  const busy = other.address().port;
  const dir = tempDesign();
  const s1 = await startServer(dir, { port: busy, open: false });
  try {
    assert.ok(s1);
    const p1 = s1.address().port;
    assert.notEqual(p1, busy);
    const s2 = await startServer(dir, { port: p1, open: false });
    assert.equal(s2, null);
    // Un autre dossier sur le même port : un seul Studio pour toutes les apps, il accueille ce projet
    const otherDir = tempDesign();
    const s3 = await startServer(otherDir, { port: p1, open: false });
    assert.equal(s3, null);
    const { projects } = await (await fetch(`http://127.0.0.1:${p1}/api/projects`)).json();
    const proj = projects.find(p => p.design === realpathSync(otherDir));
    assert.ok(proj, 'projet enregistré dans le Studio en cours');
    const d = await (await fetch(`http://127.0.0.1:${p1}/api/design?p=${proj.id}`)).json();
    assert.equal(d.root, realpathSync(otherDir));
  } finally {
    s1.closeAllConnections?.(); await new Promise(ok => s1.close(ok));
    other.closeAllConnections?.(); await new Promise(ok => other.close(ok));
  }
});

test('CLI : option inconnue refusée avec la liste des options possibles', () => {
  const dir = tempDesign();
  const r = cli(dirname(dir), 'compare', 'Écran', '--lable', 'x');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Option inconnue pour « compare » : --lable\. Options possibles : --only, --no-judge, --no-images, --label/);
});
