// Un Studio, plusieurs apps : registre de projets et isolation complète entre projets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { tempDesign, serve } from './helpers.js';
import { registerProject, listProjects, findProject, renameProject, forgetProject, designDirOf, registryPath, readRegistry, defaultName } from '../lib/projects.js';
import { startServer } from '../lib/server.js';
import { generate } from '../lib/models.js';
import { withProjectEnv, getEnv } from '../lib/env.js';

process.env.GETDESIGN_NO_OPEN = '1';
const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'getdesign.js');

/** Projet de test : app/design avec un nom et une référence propre. */
function app(name, refTitle) {
  const dir = tempDesign();
  writeFileSync(join(dir, 'design.config.json'), JSON.stringify({ name }));
  writeFileSync(join(dir, 'moodboard', 'refs.json'), JSON.stringify({ refs: [{ id: refTitle.toLowerCase(), title: refTitle }] }));
  writeFileSync(join(dir, 'moodboard', 'images', 'secret.png'), refTitle);
  return dir;
}

async function closeServer(s) { s.closeAllConnections?.(); await new Promise(ok => s.close(ok)); }

/** Ouvre un flux SSE et collecte les événements. */
async function listen(url) {
  const ac = new AbortController();
  const r = await fetch(url, { signal: ac.signal });
  const events = [];
  (async () => {
    const dec = new TextDecoder(); let buf = '';
    try {
      for await (const chunk of r.body) {
        buf += dec.decode(chunk);
        let i; while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); const ev = block.match(/^event: (.*)$/m); if (ev) events.push({ event: ev[1], data: JSON.parse(block.match(/^data: (.*)$/m)[1]) }); }
      }
    } catch {}
  })();
  return { events, close: () => ac.abort() };
}

test('registre : enregistrement par chemin (app ou design/), sans doublon, ids uniques, renommer, retirer sans rien supprimer', () => {
  const a = app('QuranPWA', 'A');
  const root = dirname(a);
  assert.equal(designDirOf(root), realpathSync(a));
  assert.equal(designDirOf(a), realpathSync(a));
  assert.equal(designDirOf(mkdtempSync(join(tmpdir(), 'vide-'))), null);

  const r1 = registerProject(root);
  assert.equal(r1.created, true);
  assert.equal(r1.project.name, 'QuranPWA');
  assert.equal(r1.project.id, 'quranpwa'.slice(0, 8) === 'quranpwa' ? r1.project.id : r1.project.id);
  assert.match(r1.project.id, /^quranpwa(-\d+)?$/);
  const r2 = registerProject(a); // même projet, par son dossier design/
  assert.equal(r2.created, false);
  assert.equal(r2.project.id, r1.project.id);

  const b = app('QuranPWA', 'B'); // même nom, autre dossier → autre id
  const rb = registerProject(dirname(b));
  assert.notEqual(rb.project.id, r1.project.id);

  assert.equal(renameProject(rb.project.id, 'Quran Kids').name, 'Quran Kids');
  assert.equal(findProject(dirname(b)).name, 'Quran Kids');

  forgetProject(rb.project.id);
  assert.equal(findProject(rb.project.id), null);
  assert.ok(existsSync(join(b, 'tokens.json')), 'le dossier design/ reste intact');
  assert.ok(readRegistry().projects.some(p => p.id === r1.project.id));
  assert.throws(() => registerProject(mkdtempSync(join(tmpdir(), 'vide-'))), /getdesign init/);
});

test('nom par défaut : design.config.json, sinon package.json, sinon dossier ; « Mon app » du modèle ignoré', () => {
  const d = tempDesign();
  writeFileSync(join(d, 'design.config.json'), '{"name":"Mon app"}');
  writeFileSync(join(dirname(d), 'package.json'), '{"name":"@moi/quranpwa"}');
  assert.equal(defaultName(d), 'quranpwa');
  const e = tempDesign();
  assert.match(defaultName(e), /^getdesign-test-/);
});

test('migration en douceur : un design/ existant est enregistré tel quel, aucun fichier ajouté ni modifié dans design/', async () => {
  const dir = app('Ancien', 'Vieux');
  const before = readdirSync(dir).sort();
  const refs = readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8');
  const s = await startServer(dir, { port: 0, open: false });
  try {
    const port = s.address().port;
    const d = await (await fetch(`http://127.0.0.1:${port}/api/design`)).json(); // sans ?p : projet lancé
    assert.equal(d.current.name, 'Ancien');
    assert.equal(d.moodboard.refs[0].title, 'Vieux');
  } finally { await closeServer(s); }
  // build/ existait déjà avant (tokens générés au lancement du Studio) ; rien d'autre
  assert.deepEqual(readdirSync(dir).filter(f => f !== 'build').sort(), before.filter(f => f !== 'build'));
  assert.equal(readFileSync(join(dir, 'moodboard', 'refs.json'), 'utf8'), refs);
});

test('Studio multi-projets : chaque projet ne voit que son dossier (API, fichiers, écritures, live reload, clés)', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const a = app('Alpha', 'RefA'), b = app('Beta', 'RefB');
  writeFileSync(join(dirname(a), '.env'), 'ANTHROPIC_API_KEY=cle-alpha\n');
  const pb = registerProject(b).project;
  const s = await startServer(a, { port: 0, open: false });
  const base = `http://127.0.0.1:${s.address().port}`;
  const pa = findProject(a);
  const get = async p => (await fetch(base + p)).json();
  try {
    const { projects, defaultId } = await get('/api/projects');
    assert.equal(defaultId, pa.id);
    assert.ok(projects.some(p => p.id === pb.id) && projects.some(p => p.id === pa.id));

    // Lecture : données et racine de chaque projet
    const da = await get(`/api/design?p=${pa.id}`), db = await get(`/api/design?p=${pb.id}`);
    assert.deepEqual(da.moodboard.refs.map(r => r.title), ['RefA']);
    assert.deepEqual(db.moodboard.refs.map(r => r.title), ['RefB']);
    assert.equal(da.current.id, pa.id); assert.equal(db.current.id, pb.id);
    assert.notEqual(da.root, db.root);

    // Clés : le .env d'Alpha ne sert pas à Beta, et n'entre pas dans process.env
    assert.ok(da.providers.includes('claude'));
    assert.ok(!db.providers.includes('claude'));
    assert.equal(process.env.ANTHROPIC_API_KEY, undefined);

    // Fichiers : /p/<id>/design/… lit le bon dossier, et ne sort pas de son dossier
    assert.equal(await (await fetch(`${base}/p/${pb.id}/design/moodboard/images/secret.png`)).text(), 'RefB');
    assert.equal(await (await fetch(`${base}/p/${pa.id}/design/moodboard/images/secret.png`)).text(), 'RefA');
    const rel = `../../${dirname(b).split('/').pop()}/design/moodboard/images/secret.png`;
    const esc = await fetch(`${base}/p/${pa.id}/design/${encodeURIComponent(rel)}`);
    assert.equal(esc.status, 404);
    assert.ok((await fetch(`${base}/p/${pa.id}/tokens.css`)).ok);

    // Live reload : un changement dans Beta ne prévient que les onglets de Beta
    const la = await listen(`${base}/events?p=${pa.id}`), lb = await listen(`${base}/events?p=${pb.id}`);
    await new Promise(ok => setTimeout(ok, 150));
    // Écriture : une référence ajoutée dans Beta n'arrive que dans Beta
    const add = await fetch(`${base}/api/refs?p=${pb.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Nouvelle', url: 'https://example.com' }) });
    assert.equal(add.status, 200);
    assert.deepEqual(JSON.parse(readFileSync(join(a, 'moodboard', 'refs.json'), 'utf8')).refs.map(r => r.title), ['RefA']);
    assert.deepEqual(JSON.parse(readFileSync(join(b, 'moodboard', 'refs.json'), 'utf8')).refs.map(r => r.title), ['Nouvelle', 'RefB']);
    for (let i = 0; i < 40 && !lb.events.some(e => e.event === 'change'); i++) await new Promise(ok => setTimeout(ok, 50));
    await new Promise(ok => setTimeout(ok, 300));
    assert.ok(lb.events.some(e => e.event === 'change'), 'Beta prévenu');
    // (sur macOS, les écritures de build/ d'Alpha à son ouverture peuvent arriver en retard : on ne regarde que le moodboard)
    assert.deepEqual(la.events.filter(e => e.event === 'change' && e.data.files.some(f => f.startsWith('moodboard'))), [], 'Alpha pas prévenu');
    la.close(); lb.close();

    // Projet inconnu : erreur claire, pas de repli silencieux sur un autre projet
    const unk = await fetch(`${base}/api/design?p=inconnu`);
    assert.equal(unk.status, 404);
    assert.match((await unk.json()).error, /introuvable/);
  } finally { await closeServer(s); }
});

test('clés par projet : generate() utilise la clé du projet de la requête, jamais celle d\'un autre', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const api = await serve((req, e, res) => { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":{"message":"bad"}}'); });
  process.env.ANTHROPIC_BASE_URL = api.url;
  try {
    const a = tempDesign(), b = tempDesign();
    writeFileSync(join(dirname(a), '.env'), 'ANTHROPIC_API_KEY=cle-alpha\n');
    await withProjectEnv(a, () => generate('claude', { system: 's', prompt: 'p' }).catch(() => {}));
    assert.equal(api.requests.at(-1).headers['x-api-key'], 'cle-alpha');
    await assert.rejects(withProjectEnv(b, () => generate('claude', { system: 's', prompt: 'p' })), /clé ANTHROPIC_API_KEY absente/);
    assert.equal(withProjectEnv(b, () => getEnv('ANTHROPIC_API_KEY')), undefined);
    // Le shell garde la priorité, comme avant
    process.env.ANTHROPIC_API_KEY = 'cle-shell';
    assert.equal(withProjectEnv(a, () => getEnv('ANTHROPIC_API_KEY')), 'cle-shell');
  } finally { delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_BASE_URL; await api.close(); }
});

test('Studio : ajout d\'un projet depuis le Studio (dossier existant, ou installation si pas de design/)', async () => {
  const s = await startServer(null, { port: 0, open: false });
  const base = `http://127.0.0.1:${s.address().port}`;
  const post = body => fetch(`${base}/api/projects`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const existing = app('Gamma', 'RefG');
    let r = await post({ path: dirname(existing) });
    assert.equal(r.status, 200);
    const g = (await r.json()).project;
    assert.equal(g.name, 'Gamma');

    const empty = mkdtempSync(join(tmpdir(), 'nouvelle-app-'));
    r = await post({ path: empty });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).needsInit, true);
    assert.ok(!existsSync(join(empty, 'design')), 'rien n\'est installé sans confirmation');
    r = await post({ path: empty, init: true, name: 'Delta' });
    assert.equal(r.status, 200);
    const dlt = (await r.json()).project;
    assert.equal(dlt.name, 'Delta');
    assert.ok(existsSync(join(empty, 'design', 'tokens.json')));

    r = await post({ path: join(empty, 'nexiste-pas') });
    assert.equal(r.status, 400);

    // Navigation dans les dossiers : les apps qui ont déjà design/ sont signalées
    // (dossier parent dédié : le dossier temporaire du système peut contenir des milliers d'entrées)
    const parent = mkdtempSync(join(tmpdir(), 'browse-'));
    mkdirSync(join(parent, 'mon-app', 'design'), { recursive: true });
    writeFileSync(join(parent, 'mon-app', 'design', 'tokens.json'), '{}');
    mkdirSync(join(parent, 'autre'));
    const br = await (await fetch(`${base}/api/browse?path=${encodeURIComponent(parent)}`)).json();
    assert.deepEqual(br.dirs.map(d => [d.name, d.hasDesign]), [['mon-app', true], ['autre', false]]);

    // Renommer / retirer
    r = await fetch(`${base}/api/projects/${dlt.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Delta 2' }) });
    assert.equal((await r.json()).name, 'Delta 2');
    r = await fetch(`${base}/api/projects/${dlt.id}`, { method: 'DELETE' });
    assert.equal(r.status, 200);
    assert.ok(existsSync(join(empty, 'design', 'tokens.json')));
  } finally { await closeServer(s); }
});

test('Studio : écritures refusées depuis une autre origine (page web) ou un autre Host', async () => {
  const s = await startServer(tempDesign(), { port: 0, open: false });
  const port = s.address().port;
  try {
    let r = await fetch(`http://127.0.0.1:${port}/api/projects`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ path: '/tmp', init: true }) });
    assert.equal(r.status, 403);
    const status = await new Promise((ok, ko) => request({ host: '127.0.0.1', port, path: '/api/projects', headers: { host: 'evil.example' } }, res => { res.resume(); ok(res.statusCode); }).on('error', ko).end());
    assert.equal(status, 403);
    r = await fetch(`http://127.0.0.1:${port}/api/projects`, { method: 'GET', headers: { origin: `http://localhost:${port}` } });
    assert.equal(r.status, 200);
  } finally { await closeServer(s); }
});

test('CLI : projects add / list / rename / remove, et --project depuis n\'importe quel dossier', () => {
  const env = { ...process.env, GETDESIGN_NO_OPEN: '1' };
  const run = (cwd, ...args) => spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: 'utf8' });
  const d = app('Epsilon', 'RefE');
  const elsewhere = mkdtempSync(join(tmpdir(), 'ailleurs-'));
  let r = run(elsewhere, 'projects', 'add', dirname(d), '--name', 'Epsilon App');
  assert.equal(r.status, 0, r.stderr);
  const id = findProject(d).id;
  r = run(elsewhere, 'projects');
  assert.match(r.stdout, /Epsilon App/);
  r = run(elsewhere, 'tokens', '--project', id);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(d, 'build', 'tokens.css')));
  r = run(elsewhere, 'tokens');
  assert.equal(r.status, 1);
  r = run(elsewhere, 'projects', 'rename', id, 'Epsilon', 'Pro');
  assert.match(r.stdout, /Epsilon Pro/);
  r = run(elsewhere, 'projects', 'add', mkdtempSync(join(tmpdir(), 'vide-')));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--init/);
  r = run(elsewhere, 'projects', 'remove', id);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /n'est pas touché/);
  assert.ok(existsSync(join(d, 'tokens.json')));
  // init enregistre le projet
  const fresh = mkdtempSync(join(tmpdir(), 'init-'));
  r = run(fresh, 'init');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(findProject(fresh));
  assert.ok(existsSync(registryPath()));
});
