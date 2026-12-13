import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync, watch, mkdirSync, unlinkSync } from 'node:fs';
import { join, extname, normalize, dirname, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { readDesign, readJson, readConfig, IMAGE_EXT } from './context.js';
import { checkUx, rulesFor, lastRun } from './ux.js';
import { withProjectEnv } from './env.js';
import { listProjects, findProject, registerProject, renameProject, forgetProject, touchProject, browse, designDirOf, expandPath } from './projects.js';
import { init } from './init.js';
import { buildTokens } from './tokens.js';
import { compare, fuse, estimateCompare, formatUsd } from './compare.js';
import { iterate } from './iterate.js';
import { readBank, bankHome, bankStats, useInProject as useBankInProject, updateSite } from './bank.js';
import { auditResearch } from './research.js';
import { availableProviders, activeProviders, DEFAULT_MODELS, GEMINI_CATALOGUE, priceOf } from './models.js';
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

/**
 * Studio multi-projets. Un seul serveur sert toutes les apps enregistrées (~/.getdesign/projects.json) ;
 * chaque requête porte son projet (?p=<id>, ou /p/<id>/… pour les fichiers) et n'accède qu'à SON dossier
 * design/. Chaque projet a son propre watcher, ses propres clients live (SSE) et ses propres clés (.env).
 *
 * @param {string|null} dir  dossier design du projet lancé (projet par défaut), ou null (liste des projets)
 */
export async function startServer(dir, { port = 4321, open = true } = {}) {
  let launched = null;
  if (dir) {
    launched = registerProject(dir).project;
  }

  const contexts = new Map(); // id → contexte de projet
  const json = (res, code, data) => { res.writeHead(code, { 'content-type': MIME['.json'] }); res.end(JSON.stringify(data)); };
  const body = req => new Promise((ok, ko) => {
    let b = ''; req.on('data', c => { b += c; if (b.length > 30e6) ko(new Error('Trop gros')); });
    req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { ko(e); } });
  });
  const safe = (root, rel) => {
    let p;
    try { p = normalize(join(root, decodeURIComponent(rel))); } catch { return null; }
    return p === root || p.startsWith(root + sep) ? p : null;
  };
  const serveFile = (res, p) => {
    if (!p || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(p));
  };

  /** Contexte d'un projet : créé à la première visite (tokens construits, watcher sur SON dossier design/). */
  async function contextOf(id) {
    const proj = findProject(id);
    if (!proj || proj.missing) {
      const old = contexts.get(id); if (old) { old.close(); contexts.delete(id); }
      return null;
    }
    const cur = contexts.get(id);
    if (cur && cur.dir === proj.design) { cur.project = proj; return cur; }
    if (cur) { cur.close(); contexts.delete(id); }
    // Tokens construits avant d'ouvrir le watcher : le build initial ne déclenche pas de rechargement.
    try { await withProjectEnv(proj.design, () => buildTokens(proj.design)); } catch (e) { console.warn(`⚠ tokens (${proj.name}) : ` + e.message); }
    if (contexts.has(id)) return contexts.get(id); // créé entre-temps par une requête parallèle
    const ctx = makeContext(proj);
    contexts.set(id, ctx);
    return ctx;
  }

  function makeContext(proj) {
    const dir = proj.design;
    const clients = new Set();
    const ctx = {
      id: proj.id, dir, project: proj, clients, jobs: 0,
      info: () => ({ id: ctx.project.id, name: ctx.project.name, root: ctx.project.root, design: dir }),
      send: (event, data) => { for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); },
      /** Suit une tâche longue (comparaison…) pour l'afficher dans le sélecteur de projets. */
      track: promise => { ctx.jobs++; return promise.finally(() => { ctx.jobs--; }); },
    };
    // Live reload : tout changement dans CE design/ rafraîchit les onglets de CE projet ; tokens.json → rebuild.
    let timer; const changed = new Set(); let watcher = null;
    try {
      watcher = watch(dir, { recursive: true }, (_, file) => {
        if (!file) return;
        changed.add(String(file));
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const files = [...changed]; changed.clear();
          if (files.some(f => f === 'tokens.json' || f === 'design.config.json')) {
            try { await withProjectEnv(dir, () => buildTokens(dir)); } catch (e) { ctx.send('log', { level: 'error', msg: 'tokens.json : ' + e.message }); }
          }
          ctx.send('change', { files });
        }, 150);
      });
      watcher.on('error', () => {});
    } catch (e) { console.warn(`⚠ live reload indisponible pour ${proj.name} : ${e.message}`); }
    ctx.close = () => {
      clearTimeout(timer); try { watcher?.close(); } catch {}
      for (const c of clients) { try { c.end(); } catch {} }
      clients.clear();
    };
    return ctx;
  }

  /** Projet visé par la requête : ?p=<id>, sinon le projet lancé, sinon le dernier ouvert. */
  const defaultId = () => {
    if (launched && findProject(launched.id) && !findProject(launched.id).missing) return launched.id;
    return listProjects().find(p => !p.missing)?.id || null;
  };

  const projectsPayload = () => ({
    projects: listProjects().map(p => ({ id: p.id, name: p.name, root: p.root, design: p.design, missing: p.missing, openedAt: p.openedAt, busy: (contexts.get(p.id)?.jobs || 0) > 0 })),
    defaultId: defaultId(),
  });

  // Protection : le Studio écoute sur 127.0.0.1, mais une page web ouverte ailleurs pourrait viser localhost.
  // On refuse les en-têtes Host étrangers (DNS rebinding) et les écritures venues d'une autre origine.
  const allowed = req => {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    if (host && !['localhost', '127.0.0.1', '[::1]'].includes(host)) return false;
    const origin = req.headers.origin;
    if (req.method !== 'GET' && req.method !== 'HEAD' && origin) {
      try { const o = new URL(origin); if (!['localhost', '127.0.0.1', '[::1]'].includes(o.hostname)) return false; } catch { return false; }
    }
    return true;
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let path = url.pathname;
    try {
      if (!allowed(req)) return json(res, 403, { error: 'Origine refusée' });

      // ----- Projets (global) -----
      if (path === '/api/projects' && req.method === 'GET') return json(res, 200, projectsPayload());
      if (path === '/api/projects' && req.method === 'POST') {
        const b = await body(req);
        const target = expandPath(b.path);
        if (!target) return json(res, 400, { error: 'Indique le dossier de l\'app' });
        if (!existsSync(target) || !statSync(target).isDirectory()) return json(res, 400, { error: `Dossier introuvable : ${target}` });
        if (!designDirOf(target)) {
          if (!b.init) return json(res, 409, { error: `Pas encore de dossier design/ dans ${target}.`, needsInit: true, path: target });
          await init(target);
        }
        try {
          const { project, created } = registerProject(target, { name: b.name });
          return json(res, 200, { project, created });
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      const pM = path.match(/^\/api\/projects\/([\w-]+)$/);
      if (pM && req.method === 'PATCH') {
        const b = await body(req);
        try { const p = renameProject(pM[1], b.name); contexts.get(p.id)?.send('change', { files: ['project'] }); return json(res, 200, p); } catch (e) { return json(res, 400, { error: e.message }); }
      }
      if (pM && req.method === 'DELETE') {
        try { forgetProject(pM[1]); contexts.get(pM[1])?.close(); contexts.delete(pM[1]); return json(res, 200, { ok: true }); } catch (e) { return json(res, 404, { error: e.message }); }
      }
      if (path === '/api/browse' && req.method === 'GET') {
        try { return json(res, 200, browse(url.searchParams.get('path') || '~')); } catch (e) { return json(res, 400, { error: e.message }); }
      }

      // ----- Partagé entre projets -----
      if (path === '/lib/palette.js') return serveFile(res, join(LIB, 'palette.js'));
      if (path.startsWith('/library/images/')) return serveFile(res, safe(join(libraryHome(), 'images'), path.slice(16)));
      if (path.startsWith('/bank/sites/')) return serveFile(res, safe(join(bankHome(), 'sites'), decodeURIComponent(path.slice(12))));

      // ----- Projet : /p/<id>/… (fichiers) ou ?p=<id> (API, live) -----
      let id = url.searchParams.get('p');
      const fileM = path.match(/^\/p\/([\w-]+)(\/.*)$/);
      if (fileM) { id = fileM[1]; path = fileM[2]; }
      const isProjectRoute = fileM || path === '/events' || path.startsWith('/api/') || path === '/tokens.css' || path.startsWith('/design/');
      if (isProjectRoute) {
        id ||= defaultId();
        const ctx = id && await contextOf(id);
        if (!ctx) return json(res, 404, { error: id ? `Projet introuvable : ${id}` : 'Aucun projet. Ajoute le dossier d\'une app.', noProject: true });
        if (path === '/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
          res.write('retry: 1000\n\n'); ctx.clients.add(res);
          touchProject(ctx.id);
          return req.on('close', () => ctx.clients.delete(res));
        }
        return await withProjectEnv(ctx.dir, () => handleProject(ctx, req, res, url, path));
      }

      // Fichiers du Studio
      if (path === '/' || path === '/index.html') return serveFile(res, join(STUDIO, 'index.html'));
      return serveFile(res, safe(STUDIO, path.slice(1)));
    } catch (e) {
      if (!res.headersSent) json(res, 500, { error: e.message }); else res.end();
    }
  });

  /** Routes d'un projet : ne voient que ctx.dir. */
  async function handleProject(ctx, req, res, url, path) {
    const dir = ctx.dir;
    const send = ctx.send;
    const safeAudit = () => { try { return auditResearch(dir); } catch { return null; } };
    const safeProject = () => { try { return projectSummary(dir); } catch (e) { return { error: e.message }; } };
    const readRefs = () => readRefsOf(dir);
    const writeRefs = d => writeRefsOf(dir, d);
    const validColors = c => Array.isArray(c) ? c.filter(x => /^#[0-9A-F]{6}$/i.test(x?.hex)).slice(0, 8).map(x => ({ hex: x.hex.toUpperCase(), share: Number(x.share) || 0, ...(x.accent ? { accent: true } : {}) })) : undefined;

    if (path === '/api/design' && req.method === 'GET') {
      const tasteFile = join(dir, 'taste.md');
      const lib = readLibrary();
      return json(res, 200, { ...readDesign(dir), audit: safeAudit(), ux: (() => { try { const r = checkUx(dir); return { ...r.ux, ok: r.ok, problems: r.problems, tips: r.tips, rules: Object.fromEntries(r.ux.contextes.map(c => [c.id, rulesFor(c)])), dernier: lastRun(dir) }; } catch { return null; } })(),
        taste: { md: existsSync(tasteFile) ? readFileSync(tasteFile, 'utf8') : '', count: tasteProfile(dir).count },
        library: { home: libraryHome(), families: listFamilies().map(({ path: _p, ...f }) => f), refs: lib.refs || [] },
        bench: { list: listBenches(dir), score: benchScore(dir) },
        bank: (() => { try { const b = readBank(); return { ...bankStats(), sites: b.sites.map(({ fiche, ...x }) => ({ ...x, fiche: fiche.split('\n').slice(0, 6).join('\n') })), items: b.items }; } catch { return null; } })(),
        project: safeProject(), current: ctx.info(), byScreen: (() => { try { return versionsByScreen(dir); } catch { return []; } })(), screens: (() => { try { return screensOf(dir).map(s => s.name); } catch { return []; } })(), providers: (() => { const c = readConfig(dir); const ready = availableProviders(); return activeProviders(c).filter(p => ready.includes(p)); })(),
        active: activeProviders(readConfig(dir)), defaultModels: DEFAULT_MODELS,
        models: { ...DEFAULT_MODELS, ...(readConfig(dir).models || {}) }, pro: readConfig(dir).generation?.pro || 'off', directions: Number(readConfig(dir).generation?.directions) || 3,
        catalogue: GEMINI_CATALOGUE.map(m => ({ id: m.id, label: m.label, tier: m.tier, ...priceOf(m.id, { pricing: readConfig(dir).pricing }) })), root: dir, canCapture: !!findBrowser() });
    }
    if (path === '/tokens.css') return serveFile(res, join(dir, 'build', 'tokens.css'));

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
      ctx.track(extractComponents(dir, { version: b.version, file: b.file, force: !!b.force, log: msg => send('log', { msg }) }))
        .then(() => send('components-done', {}))
        .catch(e => send('log', { level: 'error', msg: e.message }));
      return json(res, 202, { ok: true });
    }

    // Banc d'essai à l'aveugle
    if (path === '/api/bench' && req.method === 'POST') {
      const b = await body(req);
      if (!b.task?.trim() && !b.version) return json(res, 400, { error: 'Demande vide' });
      ctx.track(runBench(dir, b.task || '', { only: Array.isArray(b.only) && b.only.length ? b.only : undefined, version: b.version || undefined, bare: !!b.bare, log: msg => send('log', { msg }) }))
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

    // Coût estimé d'une comparaison (aucun appel modèle)
    const costOpts = b => ({
      ...(Number(b.directions) >= 1 && Number(b.directions) <= 6 ? { directions: Number(b.directions) } : {}),
      ...(['off', 'render', 'all'].includes(b.pro) ? { pro: b.pro } : {}),
      ...(Array.isArray(b.only) && b.only.length ? { only: b.only } : {}),
    });
    if (path === '/api/estimate' && req.method === 'POST') {
      const b = await body(req);
      try {
        const e = estimateCompare(dir, String(b.task || ''), { ...costOpts(b), judge: b.judge !== false, images: b.images !== false, diverge: b.diverge !== false });
        return json(res, 200, { ...e, text: e.min === null ? 'prix inconnu' : e.min === e.max ? formatUsd(e.max) : `${formatUsd(e.min)} à ${formatUsd(e.max)}` });
      } catch (e) { return json(res, 400, { error: e.message }); }
    }

    // Modèles Gemini du projet : économique, puissant, et où utiliser le puissant (design.config.json)
    if (path === '/api/config/models' && req.method === 'POST') {
      const b = await body(req);
      const known = new Set(GEMINI_CATALOGUE.map(m => m.id));
      const ok = v => typeof v === 'string' && (known.has(v) || /^gemini-[\w.-]+$/.test(v));
      const cp = join(dir, 'design.config.json');
      const c = readJson(cp, {});
      c.models = { ...(c.models || {}) };
      if (b.gemini !== undefined) { if (!ok(b.gemini)) return json(res, 400, { error: 'Modèle Gemini inconnu' }); c.models.gemini = b.gemini; }
      if (b.geminiPro !== undefined) { if (!ok(b.geminiPro)) return json(res, 400, { error: 'Modèle Gemini inconnu' }); c.models.geminiPro = b.geminiPro; }
      c.generation = { ...(c.generation || {}) };
      if (b.pro !== undefined) { if (!['off', 'render', 'all'].includes(b.pro)) return json(res, 400, { error: 'pro : off, render ou all' }); c.generation.pro = b.pro; }
      if (b.directions !== undefined) { const n = Number(b.directions); if (!(n >= 1 && n <= 6)) return json(res, 400, { error: 'directions : 1 à 6' }); c.generation.directions = n; }
      writeFileSync(cp, JSON.stringify(c, null, 2) + '\n');
      return json(res, 200, { ok: true, models: c.models, generation: c.generation });
    }

    // Comparaison (Gemini seul par défaut : plusieurs directions du même modèle)
    if (path === '/api/compare' && req.method === 'POST') {
      const b = await body(req);
      if (!b.task?.trim()) return json(res, 400, { error: 'Demande vide' });
      // Plafond de coût : le Studio demande confirmation avant de lancer.
      const est = estimateCompare(dir, b.task.trim(), { ...costOpts(b), judge: b.judge !== false, images: b.images !== false, diverge: b.diverge !== false });
      if (est.maxCostUsd && est.max !== null && est.max > est.maxCostUsd && !b.force) return json(res, 402, { error: `Coût estimé jusqu'à ${formatUsd(est.max)}, au-dessus de ton plafond (${formatUsd(est.maxCostUsd)}).`, kind: 'cost', estimate: est });
      ctx.track(compare(dir, b.task.trim(), { ...costOpts(b), force: !!b.force, screen: typeof b.screen === 'string' && b.screen.trim() ? b.screen.trim() : undefined, judge: b.judge !== false, images: b.images !== false, diverge: b.diverge !== false, label: typeof b.label === 'string' ? b.label.trim() || undefined : undefined, log: msg => send('log', { msg }) }))
        .then(r => send('compare-done', { id: r.id }))
        .catch(e => send('log', { level: 'error', msg: e.message }));
      return json(res, 202, { ok: true });
    }

    // Fusion de ce que l'utilisateur a choisi
    if (path === '/api/fuse' && req.method === 'POST') {
      const b = await body(req);
      ctx.track(fuse(dir, b.version || 'latest', { keep: b.keep || '', note: b.note || '', log: msg => send('log', { msg }) }))
        .then(r => send('compare-done', { id: r.id }))
        .catch(e => send('log', { level: 'error', msg: e.message }));
      return json(res, 202, { ok: true });
    }

    // Itération suivante (v2, v3…) de la proposition choisie, à partir du retour de l'utilisateur
    if (path === '/api/iterate' && req.method === 'POST') {
      const b = await body(req);
      if (!String(b.feedback || '').trim()) return json(res, 400, { error: 'Dis ce qu\'il faut changer.' });
      ctx.track(iterate(dir, b.version || 'latest', { from: typeof b.from === 'string' && b.from ? b.from : undefined, feedback: String(b.feedback), log: msg => send('log', { msg }) }))
        .then(r => send('compare-done', { id: r.id }))
        .catch(e => send('log', { level: 'error', msg: e.message }));
      return json(res, 202, { ok: true });
    }

    // Banque partagée : copier un élément ou un site dans le moodboard de ce projet ; noter ou rejeter un site
    if (path === '/api/bank/use' && req.method === 'POST') {
      const b = await body(req);
      try { return json(res, 200, { added: useBankInProject(dir, Array.isArray(b.ids) ? b.ids : [], { screen: typeof b.screen === 'string' && b.screen ? b.screen : undefined }) }); }
      catch (e) { return json(res, 400, { error: e.message }); }
    }
    if (path === '/api/bank/site' && req.method === 'POST') {
      const b = await body(req);
      try { return json(res, 200, updateSite(b.id, { ...(b.verdict ? { verdict: b.verdict } : {}), ...(b.score ? { score: b.score } : {}) })); }
      catch (e) { return json(res, 400, { error: e.message }); }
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

    res.writeHead(404); res.end('Not found');
  }

  // Port occupé : si c'est déjà un Studio getdesign, on lui confie ce projet (un seul Studio pour toutes les apps) ;
  // sinon on prend le port libre suivant.
  const wanted = port;
  const target = launched ? `/?p=${encodeURIComponent(launched.id)}` : '/';
  for (let tries = 0; ; tries++) {
    try {
      await new Promise((ok, ko) => { server.once('error', ko); server.listen(port, '127.0.0.1', () => { server.off('error', ko); ok(); }); });
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      if (await multiStudioAt(port)) {
        const link = `http://localhost:${port}${target}`;
        console.log(`\n  getdesign Studio déjà lancé → ${link}${launched ? `\n  Projet : ${launched.name} (${launched.root})` : ''}\n  (rien à relancer : le Studio en cours affiche tous tes projets ; pour l'arrêter, Ctrl+C dans son terminal)\n`);
        if (open) openBrowser(link);
        server.close();
        return null;
      }
      const running = await studioAt(port);
      if (running && dir && running === launched?.design) {
        const link = `http://localhost:${port}`;
        console.log(`\n  getdesign Studio déjà lancé pour ce dossier → ${link}\n  (rien à relancer ; pour l'arrêter, Ctrl+C dans le terminal où il tourne)\n`);
        if (open) openBrowser(link);
        server.close();
        return null;
      }
      if (tries >= 20) throw new Error(`Ports ${wanted} à ${port} occupés. Choisis-en un autre : getdesign studio --port 5000`);
      port++;
    }
  }
  const link = `http://localhost:${port}${target}`;
  if (port !== wanted) console.log(`\n  (port ${wanted} déjà pris par une autre app : le Studio utilise ${port})`);
  const all = listProjects();
  console.log(`\n  getdesign Studio → ${link}\n  ${launched ? `Projet : ${launched.name} (${launched.root})` : 'Aucun dossier design/ ici : choisis ou ajoute un projet dans le Studio.'}\n  Projets enregistrés : ${all.length ? all.map(p => p.name).join(', ') : 'aucun'}\n`);
  if (open) openBrowser(link);
  if (launched) await contextOf(launched.id);
  server.on('close', () => { for (const c of contexts.values()) c.close(); contexts.clear(); });
  return server;
}

function openBrowser(link) {
  if (process.env.GETDESIGN_NO_OPEN === '1') return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', link] : [link];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch {}
}

/** Dossier design servi par un Studio getdesign (ancienne version, un seul projet) sur ce port, ou null. */
async function studioAt(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/design`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const d = await r.json();
    return typeof d?.root === 'string' ? d.root : null;
  } catch { return null; }
}

/** true si le port sert un Studio multi-projets (cette version ou plus récente). */
async function multiStudioAt(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/projects`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return false;
    const d = await r.json();
    return Array.isArray(d?.projects);
  } catch { return false; }
}
