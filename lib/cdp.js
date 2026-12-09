// Client Chrome DevTools Protocol minimal, sans dépendance : Chrome headless piloté par
// --remote-debugging-pipe (fd 3 : vers Chrome, fd 4 : depuis Chrome, messages JSON séparés par \0).
// Sert au scraping de références (lib/scrape.js) : captures, DOM, styles calculés, animations.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findBrowser } from './importer.js';

export class BrowserError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

/**
 * Lance un Chrome headless et renvoie { send, on, close, page() }.
 * page() ouvre un onglet et renvoie une session { send(method, params), on(event, fn), waitFor(event, ms) }.
 */
export async function launchBrowser({ timeoutMs = 30_000 } = {}) {
  const exe = findBrowser();
  if (!exe) throw new BrowserError('no_browser', 'Aucun navigateur Chrome, Edge ou Chromium trouvé (définis GETDESIGN_BROWSER si besoin).');
  const profile = mkdtempSync(join(tmpdir(), 'getdesign-cdp-'));
  const args = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb',
    // WebGL en headless (sinon les canvas 3D restent vides sur les captures).
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', `--user-data-dir=${profile}`, 'about:blank'];
  if (process.platform === 'linux' && process.getuid?.() === 0) args.unshift('--no-sandbox');
  const proc = spawn(exe, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const toChrome = proc.stdio[3], fromChrome = proc.stdio[4];
  let seq = 0, buf = '', closed = false;
  const pending = new Map(), listeners = new Map();
  const emit = (key, params) => { for (const fn of listeners.get(key) || []) fn(params); };
  fromChrome.on('data', chunk => {
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const raw = buf.slice(0, i); buf = buf.slice(i + 1);
      let msg; try { msg = JSON.parse(raw); } catch { continue; }
      if (msg.id && pending.has(msg.id)) {
        const { ok, ko, method, timer } = pending.get(msg.id); pending.delete(msg.id); clearTimeout(timer);
        if (msg.error) ko(new BrowserError('cdp', `${method} : ${msg.error.message}`)); else ok(msg.result || {});
      } else if (msg.method) {
        emit(`${msg.sessionId || ''}:${msg.method}`, msg.params || {});
      }
    }
  });
  const dead = new Promise(res => proc.on('exit', () => { closed = true; for (const p of pending.values()) p.ko(new BrowserError('closed', 'Le navigateur s\'est fermé.')); pending.clear(); res(); }));
  proc.on('error', () => {});
  toChrome.on('error', () => {});

  const send = (method, params = {}, sessionId, ms = timeoutMs) => new Promise((ok, ko) => {
    if (closed) return ko(new BrowserError('closed', 'Le navigateur est fermé.'));
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); ko(new BrowserError('timeout', `${method} : pas de réponse en ${Math.round(ms / 1000)} s`)); }, ms);
    pending.set(id, { ok, ko, method, timer });
    toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  const on = (key, fn) => { if (!listeners.has(key)) listeners.set(key, new Set()); listeners.get(key).add(fn); return () => listeners.get(key)?.delete(fn); };

  // Chrome met un instant à ouvrir le tube : premier appel avec quelques essais.
  let version;
  for (let i = 0; i < 3 && !version; i++) { try { version = await send('Browser.getVersion', {}, undefined, 10_000); } catch (e) { if (i === 2) { proc.kill('SIGKILL'); throw e; } } }

  async function page() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = {
      send: (m, p, ms) => send(m, p, sessionId, ms),
      on: (ev, fn) => on(`${sessionId}:${ev}`, fn),
      waitFor: (ev, ms = timeoutMs) => new Promise(res => {
        const off = on(`${sessionId}:${ev}`, p => { clearTimeout(t); off(); res(p); });
        const t = setTimeout(() => { off(); res(null); }, ms);
      }),
      /** Évalue une expression dans la page et renvoie sa valeur (JSON). */
      eval: async (expression, ms) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId, ms);
        if (r.exceptionDetails) throw new BrowserError('eval', r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text || 'erreur JavaScript');
        return r.result?.value;
      },
      close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
    };
    await s.send('Page.enable');
    await s.send('Runtime.enable');
    return s;
  }

  async function close() {
    if (!closed) { send('Browser.close', {}, undefined, 3000).catch(() => {}); }
    await Promise.race([dead, new Promise(r => setTimeout(r, 3000))]);
    if (!closed) proc.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
  }
  return { version: version.product, send, on, page, close };
}
