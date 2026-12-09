import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, watch, mkdirSync, unlinkSync } from 'node:fs';
import { join, extname, normalize, dirname, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { readDesign, readJson, loadEnv, IMAGE_EXT } from './context.js';
import { buildTokens } from './tokens.js';
import { compare, fuse } from './compare.js';
import { auditResearch } from './research.js';
import { availableProviders, DEFAULT_MODELS } from './models.js';
import { listFamilies, readLibrary, libraryHome, saveProposal, useInProject, removeFromLibrary, promoteRef } from './library.js';
import { projectSummary, versionsByScreen, adoptProposal, adoptDirection, revertDirection } from './project.js';
import { extractComponents } from './components.js';
import { screensOf } from './research.js';
import { recordVerdict, writeTasteMd, tasteProfile } from './taste.js';
import { runBench, listBenches, vote, benchScore } from './bench.js';
import { importUrl, extractColors, readRefs as readRefsOf, writeRefs as writeRefsOf, guessSource, newId, findBrowser, updateRef, removeRef } from './importer.js';

const LIB = dirname(fileURLToPath(import.meta.url));
const STUDIO = join(LIB, '..', 'studio');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
};

export async function startServer(dir, { port = 4321, open = true } = {}) {
  loadEnv(dir);
  try { await buildTokens(dir); } catch (e) { console.warn('⚠ tokens : ' + e.message); }

  const clients = new Set();
  const send = (event, data) => { for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };

  // Live reload : tout changement dans design/ rafraîchit le Studio ; tokens.json → rebuild.
  let timer; const changed = new Set();
  const watcher = watch(dir, { recursive: true }, (_, file) => {
    if (!file) return;
    changed.add(String(file));
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const files = [...changed]; changed.clear();
      if (files.some(f => f === 'tokens.json' || f === 'design.config.json')) {
        try { await buildTokens(dir); } catch (e) { send('log', { level: 'error', msg: 'tokens.json : ' + e.message }); }
      }
      send('change', { files });
    }, 150);
  });

  const closeWatcher = () => { clearTimeout(timer); try { watcher.close(); } catch {} };
  const json = (res, code, data) => { res.writeHead(code, { 'content-type': MIME['.json'] }); res.end(JSON.stringify(data)); };
  const body = req => new Promise((ok, ko) => {
    let b = ''; req.on('data', c => { b += c; if (b.length > 30e6) ko(new Error('Trop gros')); });
    req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { ko(e); } });
  });
  const safe = (root, rel) => {
    const p = normalize(join(root, decodeURIComponent(rel)));
    return p === root || p.startsWith(root + sep) ? p : null;
  };
  const serveFile = (res, p) => {
    if (!p || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(p));
  };
  const safeAudit = () => { try { return auditResearch(dir); } catch { return null; } };
  const safeProject = () => { try { return projectSummary(dir); } catch (e) { return { error: e.message }; } };
  const readRefs = () => readRefsOf(dir);
  const writeRefs = d => writeRefsOf(dir, d);
  const validColors = c => Array.isArray(c) ? c.filter(x => /^#[0-9A-F]{6}$/i.test(x?.hex)).slice(0, 8).map(x => ({ hex: x.hex.toUpperCase(), share: Number(x.share) || 0, ...(x.accent ? { accent: true } : {}) })) : undefined;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    try {
      if (path === '/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write('retry: 1000\n\n'); clients.add(res);
        return req.on('close', () => clients.delete(res));
      }
      if (path === '/api/design' && req.method === 'GET') {
        const tasteFile = join(dir, 'taste.md');
        const lib = readLibrary();
        return json(res, 200, { ...readDesign(dir), audit: safeAudit(),
          taste: { md: existsSync(tasteFile) ? readFileSync(tasteFile, 'utf8') : '', count: tasteProfile(dir).count },
          library: { home: libraryHome(), families: listFamilies().map(({ path: _p, ...f }) => f), refs: lib.refs || [] },
          bench: { list: listBenches(dir), score: benchScore(dir) },
          project: safeProject(), byScreen: (() => { try { return versionsByScreen(dir); } catch { return []; } })(), screens: (() => { try { return screensOf(dir).map(s => s.name); } catch { return []; } })(), providers: availableProviders(), defaultModels: DEFAULT_MODELS, root: dir, canCapture: !!findBrowser() });
      }
      if (path === '/tokens.css') return serveFile(res, join(dir, 'build', 'tokens.css'));
      if (path === '/lib/palette.js') return serveFile(res, join(LIB, 'palette.js'));

      // Import d'une URL (page, galerie, image directe) → image + titre + couleurs dans le moodboard
      if (path === '/api/import' && req.method === 'POST') {
        const b = await body(req);
        try {
          const capture = b.capture === undefined || b.capture === 'auto' ? 'auto' : !!b.capture;
          const r = await importUrl(dir, b.url, { capture, note: b.note, tags: b.tags, title: b.title });
          return json(res, 200, r);
        } catch (e) {
          return json(res, e.kind === 'closed' || e.kind === 'invalid' ? 400 : 502, { error: e.message, kind: e.kind });
        }
      }
      if (path.startsWith('/design/')) return serveFile(res, safe(dir, path.slice(8)));
      if (path.startsWith('/library/images/')) return serveFile(res, safe(join(libraryHome(), 'images'), path.slice(16)));

      // Bibliothèque partagée : garder une proposition, promouvoir une référence, l'utiliser dans ce projet
      if (path === '/api/library/save' && req.method === 'POST') {
        const b = await body(req);
        try {
          const r = b.refId ? promoteRef(dir, b.refId, { family: b.family }) : saveProposal(dir, b.version, b.file, { family: b.family, note: b.note });
          send('change', { files: ['library'] }); return json(res, 200, r);
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (path === '/api/library/use' && req.method === 'POST') {
        const b = await body(req);
        try { return json(res, 200, { added: useInProject(dir, { ids: b.ids || [], family: b.family, screen: b.screen }) }); } catch (e) { return json(res, 400, { error: e.message }); }
      }
      const libM = path.match(/^\/api\/library\/([\w-]+)$/);
      if (libM && req.method === 'DELETE') {
        try { removeFromLibrary(libM[1]); send('change', { files: ['library'] }); return json(res, 200, { ok: true }); } catch (e) { return json(res, 404, { error: e.message }); }
      }

      // Choix final d'un écran, direction du projet (tokens), composants
      if (path === '/api/adopt' && req.method === 'POST') {
        const b = await body(req);
        try {
          const r = b.direction ? await adoptDirection(dir, b.version, b.file) : adoptProposal(dir, b.version, b.file, { screen: b.screen });
          return json(res, 200, r);
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (path === '/api/direction/revert' && req.method === 'POST') {
        try { return json(res, 200, await revertDirection(dir)); } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (path === '/api/components/extract' && req.method === 'POST') {
        const b = await body(req);
        extractComponents(dir, { version: b.version, file: b.file, force: !!b.force, log: msg => send('log', { msg }) })
          .then(() => send('components-done', {}))
          .catch(e => send('log', { level: 'error', msg: e.message }));
        return json(res, 202, { ok: true });
      }

      // Banc d'essai à l'aveugle
      if (path === '/api/bench' && req.method === 'POST') {
        const b = await body(req);
        if (!b.task?.trim() && !b.version) return json(res, 400, { error: 'Demande vide' });
        runBench(dir, b.task || '', { only: b.only, version: b.version || undefined, bare: !!b.bare, log: msg => send('log', { msg }) })
          .then(r => send('bench-done', { id: r.id }))
          .catch(e => send('log', { level: 'error', msg: e.message }));
        return json(res, 202, { ok: true });
      }
      const bM = path.match(/^\/api\/bench\/([\w.-]+)\/vote$/);
      if (bM && req.method === 'POST') {
        const b = await body(req);
        try { return json(res, 200, vote(dir, bM[1], b.provider, b.choice, b.reason)); } catch (e) { return json(res, 400, { error: e.message }); }
      }

      // Moodboard : ajout de référence (lien et/ou image en base64)
      if (path === '/api/refs' && req.method === 'POST') {
        const b = await body(req);
        const d = readRefs();
        const id = newId();
        const ref = { id, title: b.title || '', url: b.url || '', source: b.source || guessSource(b.url), note: b.note || '', keep: b.keep || '', avoid: b.avoid || '', tags: b.tags || [], via: b.imageData ? 'fichier' : 'lien', addedAt: new Date().toISOString() };
        if (b.imageData) {
          const ext = (extname(b.imageName || '') || '.png').toLowerCase();
          if (!IMAGE_EXT.has(ext)) return json(res, 400, { error: 'Format image non supporté' });
          mkdirSync(join(dir, 'moodboard', 'images'), { recursive: true });
          const name = `${id}${ext}`;
          writeFileSync(join(dir, 'moodboard', 'images', name), Buffer.from(b.imageData.replace(/^data:[^,]+,/, ''), 'base64'));
          ref.image = `images/${name}`;
          const colors = validColors(b.colors) || extractColors(join(dir, 'moodboard', 'images', name));
          if (colors?.length) ref.colors = colors;
        }
        d.refs = [ref, ...(d.refs || [])]; writeRefs(d);
        return json(res, 200, ref);
      }
      const refM = path.match(/^\/api\/refs\/([\w-]+)$/);
      if (refM && req.method === 'PATCH') {
        const b = await body(req);
        const fields = Object.fromEntries(['title', 'url', 'note', 'keep', 'avoid', 'tags', 'source', 'kind', 'screen', 'product', 'verdict', 'patterns'].filter(k => k in b).map(k => [k, b[k]]));
        if ('colors' in b) fields.colors = validColors(b.colors);
        try { return json(res, 200, updateRef(dir, refM[1], fields)); } catch (e) { return json(res, e.kind === 'invalid' ? 400 : 404, { error: e.message }); }
      }
      if (refM && req.method === 'DELETE') {
        try { removeRef(dir, refM[1]); } catch {}
        return json(res, 200, { ok: true });
      }

      // Édition d'un token depuis le Studio (ex : color.accent)
      if (path === '/api/token' && req.method === 'PATCH') {
        const { key, value } = await body(req);
        const tp = join(dir, 'tokens.json'); const t = readJson(tp, {});
        let node = t; const parts = String(key).split('.');
        for (const p of parts.slice(0, -1)) node = node[p] ??= {};
        const last = parts.at(-1);
        if (node[last] && typeof node[last] === 'object' && '$value' in node[last]) node[last].$value = value; else node[last] = { $value: value };
        writeFileSync(tp, JSON.stringify(t, null, 2) + '\n');
        return json(res, 200, { ok: true });
      }

      // Comparaison multi-modèles
      if (path === '/api/compare' && req.method === 'POST') {
        const b = await body(req);
        if (!b.task?.trim()) return json(res, 400, { error: 'Demande vide' });
        compare(dir, b.task.trim(), { only: b.only, screen: typeof b.screen === 'string' && b.screen.trim() ? b.screen.trim() : undefined, judge: b.judge !== false, images: b.images !== false, diverge: b.diverge !== false, label: typeof b.label === 'string' ? b.label.trim() || undefined : undefined, log: msg => send('log', { msg }) })
          .then(r => send('compare-done', { id: r.id }))
          .catch(e => send('log', { level: 'error', msg: e.message }));
        return json(res, 202, { ok: true });
      }

      // Fusion de ce que l'utilisateur a choisi
      if (path === '/api/fuse' && req.method === 'POST') {
        const b = await body(req);
        fuse(dir, b.version || 'latest', { keep: b.keep || '', note: b.note || '', log: msg => send('log', { msg }) })
          .then(r => send('compare-done', { id: r.id }))
          .catch(e => send('log', { level: 'error', msg: e.message }));
        return json(res, 202, { ok: true });
      }

      // Retour utilisateur sur une version : note, commentaire, version retenue
      const vM = path.match(/^\/api\/versions\/([\w.-]+)\/feedback$/);
      if (vM && req.method === 'POST') {
        const b = await body(req); const mp = safe(join(dir, 'versions'), join(vM[1], 'meta.json'));
        if (!mp || !existsSync(mp)) return json(res, 404, { error: 'introuvable' });
        const m = readJson(mp, {});
        const verdict = ['keep', 'reject'].includes(b.verdict) ? b.verdict : undefined;
        const prev = m.feedback?.[b.file] || {};
        const reason = typeof b.reason === 'string' ? b.reason.trim() : prev.reason || '';
        m.feedback = { ...(m.feedback || {}), [b.file]: { rating: b.rating ?? null, comment: b.comment || '', ...(verdict ? { verdict } : {}), ...(reason ? { reason } : {}), at: new Date().toISOString() } };
        // Goût appris (propre au projet) : chaque Garder / Rejeter, avec sa raison et la famille de la lecture.
        if ((verdict || '') !== (prev.verdict || '') || reason !== (prev.reason || '')) {
          const key = String(b.file).replace(/\.html$/, '');
          const reading = m.readings?.[key];
          recordVerdict(dir, { version: vM[1], file: b.file, verdict, reason, family: reading?.famille, provider: key, reading, task: m.task });
        }
        if (b.adopt) m.adopted = b.file;
        writeFileSync(mp, JSON.stringify(m, null, 2) + '\n');
        return json(res, 200, m);
      }

      // Fichiers du Studio
      if (path === '/' || path === '/index.html') return serveFile(res, join(STUDIO, 'index.html'));
      return serveFile(res, safe(STUDIO, path.slice(1)));
    } catch (e) {
      json(res, 500, { error: e.message });
    }
  });

  // Port occupé : si c'est déjà le Studio de ce dossier, on le réutilise ; sinon on prend le port libre suivant.
  const wanted = port;
  for (let tries = 0; ; tries++) {
    try {
      await new Promise((ok, ko) => { server.once('error', ko); server.listen(port, '127.0.0.1', () => { server.off('error', ko); ok(); }); });
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      const running = await studioAt(port);
      if (running && running === dir) {
        const link = `http://localhost:${port}`;
        console.log(`\n  getdesign Studio déjà lancé pour ce dossier → ${link}\n  (rien à relancer ; pour l'arrêter, Ctrl+C dans le terminal où il tourne)\n`);
        if (open) openBrowser(link);
        server.close(); closeWatcher();
        return null;
      }
      if (tries >= 20) throw new Error(`Ports ${wanted} à ${port} occupés. Choisis-en un autre : getdesign studio --port 5000`);
      port++;
    }
  }
  const link = `http://localhost:${port}`;
  if (port !== wanted) console.log(`\n  (port ${wanted} déjà pris par une autre app : le Studio utilise ${port})`);
  console.log(`\n  getdesign Studio → ${link}\n  Dossier : ${dir}\n  Modèles dispo : ${availableProviders().join(', ') || 'aucun (ajoute tes clés dans .env)'}\n`);
  if (open) openBrowser(link);
  server.on('close', closeWatcher);
  return server;
}

function openBrowser(link) {
  if (process.env.GETDESIGN_NO_OPEN === '1') return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', link] : [link];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {}
}

/** Dossier design servi par un Studio getdesign sur ce port, ou null si c'est autre chose. */
async function studioAt(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/design`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const d = await r.json();
    return typeof d?.root === 'string' ? d.root : null;
  } catch { return null; }
}
