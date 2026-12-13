// Contrôles automatiques d'un rendu, dans un vrai Chrome headless, AVANT de le montrer ou de payer une critique.
//
//   1. Garde-fou (bloquant) : la page se charge-t-elle vraiment ? Erreurs JavaScript et console, ressources du
//      projet en 404 ou injoignables, page vide, texte d'erreur affiché (« undefined », « Failed to fetch »…).
//      Une critique Gemini sur un écran cassé est de l'argent jeté : critiqueFile refuse tant que ça ne passe pas.
//   2. « Ça se comporte comme une app » (erreurs) : un seul écran actif à la fois, aucun texte masqué pour de bon
//      par un élément flottant (barre d'onglets, en-tête), cibles tactiles d'au moins 44 px sur mobile, pas de
//      défilement horizontal, contraste mesuré sur le rendu réel (pixels de la capture, pas les styles déclarés),
//      prefers-reduced-motion respecté.
//   3. Parcours (option walk) : on joue le prototype comme un utilisateur (onglets, boutons, liens internes,
//      écrans de parcours.md), on capture chaque état atteint et on refait les contrôles dans chacun.
import { inPageVisualQA } from './qa.js';
import { playFlows, readUx } from './ux.js';
import { inPageSignatureReduced, signatureProblems, readSignatures } from './signature.js';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, mkdirSync, writeFileSync, readdirSync, cpSync } from 'node:fs';
import { join, normalize, sep, extname, dirname, basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { launchBrowser } from './cdp.js';
import { findBrowser } from './importer.js';
import { setViewport, goto, SETTLE, sleep } from './scrape.js';
import { decodePng } from './png.js';

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };

const inside = (root, p) => p === root || p.startsWith(root + sep);

/**
 * Serveur statique éphémère pour contrôler un fichier : son dossier est servi à la racine (les fichiers voisins
 * comme data/ se chargent), avec /tokens.css et /design/… comme dans le Studio.
 */
export async function serveForCheck({ root, design }) {
  const server = createServer((req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
    let p = null;
    if (design && path === '/tokens.css') p = join(design, 'build', 'tokens.css');
    else if (design && path.startsWith('/design/')) { p = normalize(join(design, path.slice(8))); if (!inside(design, p)) p = null; }
    else { p = normalize(join(root, path)); if (!inside(root, p)) p = null; }
    if (p && existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
    if (!p || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('404'); }
    res.writeHead(200, { 'content-type': MIME[extname(p).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(p));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(ok => { server.closeAllConnections?.(); server.close(ok); }) };
}


/** Écrans réellement affichés : valeurs data-screen des écrans visibles au centre de la vue. */
const VISIBLE_SCREENS = `(() => { const out = new Set(); for (const [x, y] of [[0.5, 0.3], [0.5, 0.6]]) for (const e of document.elementsFromPoint(innerWidth * x, innerHeight * y)) { const s = e.closest('[data-screen]'); if (s) { out.add(s.getAttribute('data-screen')); break; } } return [...out]; })()`;
const normScreen = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
const screenFor = (screens, shown) => screens.find(s => shown.some(v => normScreen(v) && (normScreen(v) === normScreen(s.id) || normScreen(v) === normScreen(s.name))))?.name || '';

/* ---------- Fonctions exécutées dans la page (passées par toString : pas d'échappement à gérer) ---------- */

function inPageState() {
  const text = (document.body?.innerText || '').trim();
  const media = [...document.querySelectorAll('img,svg,canvas,video,picture')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40; }).length;
  const strong = /(uncaught|typeerror|referenceerror|syntaxerror|cannot read propert|is not defined|is not a function|failed to fetch|failed to load|erreur de chargement|impossible de charger|une erreur est survenue|something went wrong|error loading|\b404\b|page not found|\[object object\])/i;
  const loose = /(^|[\s>:(«])(undefined|NaN)(?=$|[\s<,.;:)»])/;
  const errors = text.split('\n').map(l => l.trim()).filter(l => l && (strong.test(l) || loose.test(l))).slice(0, 5).map(l => l.slice(0, 120));
  return { textLen: text.replace(/\s+/g, ' ').length, media, title: document.title, errors };
}

/** Contrôles de comportement d'app. Renvoie une liste de { level, code, message, details }. */
function inPageApp({ mobile, minTarget, width }) {
  const out = [];
  // En émulation mobile, Chrome élargit la vue pour montrer un contenu qui déborde : on garde la largeur de l'appareil.
  const vw = Math.min(innerWidth, width || innerWidth), vh = innerHeight;
  for (const a of document.getAnimations()) { try { if (a.effect?.getComputedTiming().iterations !== Infinity) a.finish(); } catch {} }
  const shown = el => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || Number(s.opacity) < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const desc = el => {
    if (!el || el.nodeType !== 1) return '?';
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    const label = (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 32);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls.length ? '.' + cls.join('.') : ''}${label ? ` « ${label} »` : ''}`;
  };
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const overlapRect = (a, b) => ({ left: Math.max(a.left, b.left), right: Math.min(a.right, b.right), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) });
  const view = { left: 0, top: 0, right: vw, bottom: vh };
  const area = r => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

  // 1. Un seul écran actif à la fois : deux « écrans » visibles qui se superposent dans la vue.
  const SCREEN = '[data-screen],.screen,.view,.page,[role=tabpanel]';
  const screens = [...document.querySelectorAll(SCREEN)].filter(el => !el.parentElement?.closest(SCREEN) && shown(el));
  const active = screens.map(el => ({ el, r: el.getBoundingClientRect() })).filter(x => inter(x.r, view) > 0.25 * vw * vh);
  const pairs = [];
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) if (inter(active[i].r, active[j].r) > 0.2 * vw * vh) pairs.push(`${desc(active[i].el)} + ${desc(active[j].el)}`);
  if (pairs.length) out.push({ level: 'erreur', code: 'ecrans-actifs', message: `Plusieurs écrans actifs en même temps, l'un sur l'autre (${active.length})`, details: pairs.slice(0, 4) });

  // 2. Texte masqué pour de bon par un élément flottant.
  const floats = [...document.querySelectorAll('body *')].filter(el => {
    const s = getComputedStyle(el);
    if (!['fixed', 'sticky', 'absolute'].includes(s.position)) return false;
    if (!shown(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.height > vh * 0.45 || r.width < vw * 0.4 || inter(r, view) <= 0) return false;
    if (s.position === 'absolute' && !(Number(s.zIndex) > 0)) return false;
    // Un flottant dans un flottant : on garde le parent.
    return true;
  }).filter((el, _, all) => !all.some(o => o !== el && o.contains(el)));
  const textBoxes = () => {
    const list = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      list.push({ el, r, text: n.nodeValue.trim().replace(/\s+/g, ' ').slice(0, 40) });
    }
    return list;
  };
  const hiddenUnder = (sideFloats) => {
    const found = [];
    for (const t of textBoxes()) {
      if (inter(t.r, view) <= 0 || !shown(t.el)) continue;
      for (const f of sideFloats) {
        if (f.contains(t.el)) continue;
        const fr = f.getBoundingClientRect();
        const o = inter(t.r, fr);
        if (o < 0.3 * area(t.r)) continue;
        const or = overlapRect(t.r, fr);
        const hit = document.elementFromPoint((or.left + or.right) / 2, (or.top + or.bottom) / 2);
        if ((hit && f.contains(hit)) || getComputedStyle(f).pointerEvents === 'none') { found.push(`« ${t.text} » sous ${desc(f).split(' « ')[0]}`); break; }
      }
    }
    return found;
  };
  const scrollers = [document.scrollingElement || document.documentElement, ...[...document.querySelectorAll('body *')].filter(el => {
    const s = getComputedStyle(el);
    return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4 && shown(el);
  })];
  const saved = scrollers.map(s => [s, s.scrollTop, s.style.scrollBehavior]);
  const hidden = new Set();
  // En haut du défilement : ce qui est sous un flottant du haut ne remontera jamais.
  for (const [s] of saved) { s.style.scrollBehavior = 'auto'; s.scrollTop = 0; }
  for (const x of hiddenUnder(floats.filter(f => { const r = f.getBoundingClientRect(); return r.top < vh / 2; }))) hidden.add(x);
  // En bas : ce qui reste sous un flottant du bas (barre d'onglets, lecteur) ne sera jamais lisible.
  for (const [s] of saved) s.scrollTop = s.scrollHeight;
  for (const x of hiddenUnder(floats.filter(f => { const r = f.getBoundingClientRect(); return r.bottom > vh / 2; }))) hidden.add(x);
  for (const [s, top, beh] of saved) { s.scrollTop = top; s.style.scrollBehavior = beh; }
  if (hidden.size) out.push({ level: 'erreur', code: 'texte-masque', message: `${hidden.size} texte(s) masqué(s) pour de bon par un élément flottant (même au bout du défilement)`, details: [...hidden].slice(0, 6) });

  // 3. Cibles tactiles.
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=switch],[role=checkbox],[onclick],[tabindex]:not([tabindex="-1"])';
  const small = [];
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!shown(el) || el.closest('[aria-hidden=true]')) continue;
    if (el.parentElement?.closest(INTERACTIVE)) continue;
    const s = getComputedStyle(el);
    // Lien dans une phrase : exempté (WCAG 2.5.8).
    if (el.tagName === 'A' && s.display === 'inline' && (el.parentElement?.innerText || '').trim().length > (el.innerText || '').trim().length + 20) continue;
    const r = el.getBoundingClientRect();
    if (r.width < minTarget || r.height < minTarget) small.push(`${desc(el)} : ${Math.round(r.width)}×${Math.round(r.height)} px`);
  }
  if (small.length) out.push({ level: mobile ? 'erreur' : 'avertissement', code: 'cibles', message: `${small.length} cible(s) tactile(s) sous ${minTarget} px`, details: small.slice(0, 8) });

  // 4. Débordement horizontal.
  const se = document.scrollingElement || document.documentElement;
  if (se.scrollWidth > vw + 1) {
    const clipped = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.overflowX !== 'visible') return true; } return false; };
    const culprits = [...document.querySelectorAll('body *')].filter(el => shown(el) && el.getBoundingClientRect().right > vw + 1 && !clipped(el)).filter((el, _, all) => !all.some(o => o !== el && o.contains(el)));
    out.push({ level: 'erreur', code: 'debordement', message: `Défilement horizontal : la page fait ${se.scrollWidth} px pour ${vw} px de large`, details: culprits.slice(0, 5).map(el => `${desc(el)} déborde de ${Math.round(el.getBoundingClientRect().right - vw)} px`) });
  }

  // Un écran entier qui défile aussi de côté (overflow: auto partout) : même défaut, caché dans un conteneur.
  // Les carrousels (overflow-x seul, la hauteur ne défile pas) sont voulus : on les laisse.
  const sideways = [...document.querySelectorAll('body *')].filter(el => {
    const s = getComputedStyle(el);
    if (!/(auto|scroll)/.test(s.overflowX) || !/(auto|scroll)/.test(s.overflowY) || !shown(el)) return false;
    return el.clientWidth >= vw * 0.9 && el.scrollWidth > el.clientWidth + 1;
  });
  for (const el of sideways.slice(0, 3)) out.push({ level: 'erreur', code: 'debordement', message: `Défilement horizontal dans ${desc(el).split(' « ')[0]} : ${el.scrollWidth} px de contenu pour ${el.clientWidth} px`, details: [...el.querySelectorAll('*')].filter(c => shown(c) && c.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).filter((c, _, all) => !all.some(o => o !== c && o.contains(c))).slice(0, 4).map(c => `${desc(c)} déborde`) });

  // 5. prefers-reduced-motion déclaré ? (le comportement réel est vérifié à part, en émulant le réglage)
  let declared = false, animated = false;
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    const visit = list => { for (const r of list) { if (r.conditionText && /prefers-reduced-motion/.test(r.conditionText)) declared = true; if (r.style && (r.style.animationName && r.style.animationName !== 'none' || (r.style.transitionDuration && !/^0s?$/.test(r.style.transitionDuration)))) animated = true; if (r.cssRules) visit(r.cssRules); } };
    visit(rules);
  }
  return { problems: out, motion: { declared, animated } };
}

/** Boîtes de texte visibles (pour mesurer le contraste sur les pixels). */
function inPageTextBoxes() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && out.length < 120; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName) || el.closest('[aria-hidden=true]')) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 4 || r.height < 6 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    let op = 1, hidden = false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') { hidden = true; break; } op *= Number(s.opacity); }
    if (hidden || op < 0.05) continue;
    const s = getComputedStyle(el);
    const [cr, cg, cb, ca] = rgba(s.webkitTextFillColor && s.webkitTextFillColor !== s.color && !/^rgba?\(0, 0, 0, 0\)$/.test(s.webkitTextFillColor) ? s.webkitTextFillColor : s.color);
    const size = parseFloat(s.fontSize), weight = Number(s.fontWeight) || 400;
    const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, (r.left + r.right) / 2)), Math.min(innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2)));
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) continue; // recouvert : traité par « texte masqué »
    out.push({ text: n.nodeValue.trim().replace(/\s+/g, ' ').slice(0, 40), rect: { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(innerWidth, r.right), bottom: Math.min(innerHeight, r.bottom) }, color: [cr, cg, cb, ca * op], large: size >= 24 || (size >= 18.66 && weight >= 700), size });
  }
  return out;
}

const HIDE_TEXT = `(() => { const s = document.createElement('style'); s.id = '__gd_hide_text'; s.textContent = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; } ::placeholder { color: transparent !important; }'; document.head.appendChild(s); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`;
const SHOW_TEXT = `(() => { document.getElementById('__gd_hide_text')?.remove(); return true; })()`;

function inPageReducedMotion() {
  const desc = el => el && el.nodeType === 1 ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : ''}` : '?';
  return document.getAnimations().filter(a => a.playState === 'running').map(a => {
    const t = a.effect?.getComputedTiming?.() || {};
    return { name: a.animationName || a.transitionProperty || a.id || 'animation', duration: Number(t.duration) || 0, infinite: t.iterations === Infinity, target: desc(a.effect?.target) };
  }).filter(x => x.infinite || x.duration > 150);
}

/** Éléments qui mènent ailleurs dans le prototype (onglets, boutons, liens internes). */
function inPageNavCandidates({ screens }) {
  const shown = el => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const SEL = 'nav a, nav button, [role=tab], [role=tablist] *, a[href^="#"], button, [role=button], [data-screen-target], [data-target], [data-go], [data-open], [data-nav], [onclick], summary';
  const seen = new Set(), list = [];
  let i = 0;
  for (const el of document.querySelectorAll(SEL)) {
    if (!shown(el) || el.disabled || el.closest('form') && el.type === 'submit') continue;
    if (el.tagName === 'A' && el.getAttribute('href') && !el.getAttribute('href').startsWith('#') && !el.getAttribute('href').startsWith('javascript')) continue;
    const label = (el.getAttribute('aria-label') || el.innerText || el.title || el.getAttribute('data-screen-target') || el.getAttribute('data-target') || el.getAttribute('data-go') || el.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!label) continue;
    const key = norm(label) + '|' + (el.getAttribute('href') || el.getAttribute('data-target') || el.getAttribute('data-screen-target') || '');
    if (seen.has(key)) continue;
    seen.add(key);
    const id = `gd${i++}`;
    el.setAttribute('data-gd-walk', id);
    const hay = norm(`${label} ${el.getAttribute('href') || ''} ${el.getAttribute('data-target') || ''} ${el.getAttribute('data-screen-target') || ''} ${el.getAttribute('data-go') || ''}`);
    const screen = screens.find(s => [norm(s.name), norm(s.id)].filter(Boolean).some(n => (` ${hay} `).includes(` ${n} `)));
    const inNav = !!el.closest('nav, [role=tablist], [class*=tab], [class*=nav]');
    list.push({ id, label, screen: screen?.name || '', score: (screen ? 4 : 0) + (inNav ? 2 : 0) + (el.getAttribute('role') === 'tab' ? 1 : 0) });
  }
  return list.sort((a, b) => b.score - a.score);
}

/* ---------- Contraste sur pixels ---------- */

const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export const contrastRatio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Mesure le contraste de chaque boîte de texte contre les pixels réels de son fond (capture sans le texte). */
export function measureContrast(boxes, png) {
  const img = decodePng(png);
  const failures = [];
  for (const b of boxes) {
    const { left, top, right, bottom } = b.rect;
    const px = [];
    const nx = Math.min(16, Math.max(2, Math.round((right - left) / 6))), ny = Math.min(6, Math.max(2, Math.round((bottom - top) / 6)));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = Math.min(img.width - 1, Math.floor(left + (i + 0.5) * (right - left) / nx));
      const y = Math.min(img.height - 1, Math.floor(top + (j + 0.5) * (bottom - top) / ny));
      if (x < 0 || y < 0) continue;
      const o = (y * img.width + x) * 4;
      px.push([img.data[o], img.data[o + 1], img.data[o + 2]]);
    }
    if (!px.length) continue;
    px.sort((p, q) => lum(p) - lum(q));
    const bg = px[Math.floor(px.length / 2)];
    const [r, g, bl, a] = b.color;
    const fg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), bl * a + bg[2] * (1 - a)];
    const ratio = contrastRatio(fg, bg);
    const min = b.large ? 3 : 4.5;
    if (ratio < min) failures.push({ text: b.text, ratio: Math.round(ratio * 100) / 100, min, fg: hex(fg), bg: hex(bg) });
  }
  return failures;
}
const hex = c => '#' + c.map(x => Math.round(x).toString(16).padStart(2, '0')).join('');

/* ---------- Contrôle complet ---------- */

const isLocal = (u, base) => { try { const a = new URL(u), b = new URL(base); return a.host === b.host || a.protocol === 'data:' || a.protocol === 'blob:'; } catch { return true; } };

/**
 * Charge une page et la contrôle.
 * @param {string} url
 * @param {{viewport?:{width:number,height:number}, app?:boolean, walk?:boolean, screens?:{name:string,id?:string}[], shotsDir?:string, log?:Function}} opts
 * @returns {Promise<{ok:boolean, blocking:object[], problems:object[], states:object[], info:object}>}
 */
export async function checkUrl(url, { viewport = { width: 390, height: 844 }, app = true, walk = false, screens = [], shotsDir, maxStates = 12, signatures = [], ux = null, log = () => {} } = {}) {
  const mobile = viewport.width < 700;
  const browser = await launchBrowser();
  const problems = [];
  const states = [];
  const info = { url, viewport };
  try {
    const p = await browser.page();
    await setViewport(p, { ...viewport, mobile, deviceScaleFactor: 1 });
    const events = { exceptions: [], console: [], network: [], logs: [] };
    const reqs = new Map();
    await p.send('Network.enable').catch(() => {});
    await p.send('Log.enable').catch(() => {});
    p.on('Runtime.exceptionThrown', e => events.exceptions.push((e.exceptionDetails?.exception?.description || e.exceptionDetails?.text || 'exception').split('\n')[0].slice(0, 200)));
    p.on('Runtime.consoleAPICalled', e => { if (e.type === 'error' || e.type === 'assert') events.console.push((e.args || []).map(a => a.value ?? a.description ?? '').join(' ').split('\n')[0].slice(0, 200)); });
    p.on('Network.requestWillBeSent', e => reqs.set(e.requestId, e.request?.url));
    p.on('Network.responseReceived', e => { const s = e.response?.status; if (s >= 400) events.network.push({ url: e.response.url, why: `HTTP ${s}` }); });
    p.on('Network.loadingFailed', e => { if (!e.canceled && !/ERR_ABORTED/.test(e.errorText || '')) events.network.push({ url: reqs.get(e.requestId) || '?', why: e.errorText }); });
    p.on('Log.entryAdded', e => { const x = e.entry || {}; if (x.level === 'error' && x.source !== 'network') events.logs.push(`${x.text || ''}`.slice(0, 200)); });

    const load = async () => {
      await goto(p, url, { waitMs: 300, timeoutMs: 45_000 });
      await p.eval(SETTLE, 20_000).catch(() => {});
      await sleep(500);
    };
    await load();

    // 1. Garde-fou
    const blockingFrom = (st, where = '') => {
      const out = [];
      const at = where ? ` (${where})` : '';
      for (const x of [...new Set(events.exceptions)]) out.push({ level: 'bloquant', code: 'exception', message: `Erreur JavaScript${at} : ${x}` });
      for (const x of [...new Set([...events.console, ...events.logs])]) out.push({ level: 'bloquant', code: 'console', message: `Erreur console${at} : ${x}` });
      const net = events.network.filter(n => !/favicon\.ico$/.test(n.url));
      const local = net.filter(n => isLocal(n.url, url)), ext = net.filter(n => !isLocal(n.url, url));
      if (local.length) out.push({ level: 'bloquant', code: 'ressource', message: `${local.length} ressource(s) du prototype introuvable(s)${at}`, details: [...new Set(local.map(n => `${decodeURIComponent(new URL(n.url, url).pathname)} : ${n.why}`))].slice(0, 8) });
      if (ext.length) out.push({ level: 'avertissement', code: 'ressource-externe', message: `${ext.length} ressource(s) externe(s) non chargée(s) (réseau ?)${at}`, details: [...new Set(ext.map(n => `${n.url.slice(0, 90)} : ${n.why}`))].slice(0, 5) });
      if (st && st.textLen < 3 && st.media === 0) out.push({ level: 'bloquant', code: 'vide', message: `Page vide${at} : ni texte ni image visibles` });
      if (st?.errors?.length) out.push({ level: 'bloquant', code: 'texte-erreur', message: `Texte d'erreur affiché${at}`, details: st.errors });
      events.exceptions = []; events.console = []; events.logs = []; events.network = [];
      return out;
    };
    const st = await p.eval(`(${inPageState})()`).catch(e => ({ textLen: 0, media: 0, errors: [`page illisible : ${e.message}`] }));
    info.title = st.title;
    problems.push(...blockingFrom(st));

    // 2. Comportement d'app
    const appChecks = async (where = '') => {
      const out = [];
      const at = where ? ` (${where})` : '';
      const r = await p.eval(`(${inPageApp})(${JSON.stringify({ mobile, minTarget: mobile ? 44 : 24, width: viewport.width })})`, 30_000).catch(e => ({ problems: [{ level: 'avertissement', code: 'controle', message: `Contrôles impossibles : ${e.message}` }], motion: {} }));
      out.push(...r.problems.map(x => ({ ...x, message: x.message + at })));
      // Visual QA : collisions, placeholders IA, titres cassés, rayons, point focal, grille de 4 px.
      const qa = await p.eval(`(${inPageVisualQA})(${JSON.stringify({ width: viewport.width })})`, 30_000).catch(e => [{ level: 'avertissement', code: 'controle', message: `Visual QA impossible : ${e.message}` }]);
      out.push(...qa.map(x => ({ ...x, message: x.message + at })));
      try {
        const boxes = await p.eval(`(${inPageTextBoxes})()`, 20_000);
        await p.eval(HIDE_TEXT, 10_000);
        const shot = await p.send('Page.captureScreenshot', { format: 'png' }, 30_000);
        await p.eval(SHOW_TEXT, 10_000);
        const fails = measureContrast(boxes, Buffer.from(shot.data, 'base64'));
        if (fails.length) out.push({ level: 'erreur', code: 'contraste', message: `${fails.length} texte(s) sous le contraste AA, mesuré sur le rendu${at}`, details: fails.slice(0, 8).map(f => `« ${f.text} » : ${f.ratio}:1 (min ${f.min}:1, ${f.fg} sur ${f.bg})`) });
      } catch (e) { out.push({ level: 'avertissement', code: 'controle', message: `Contraste non mesuré${at} : ${e.message}` }); }
      return { out, motion: r.motion || {} };
    };
    if (app) {
      const r = await appChecks();
      problems.push(...r.out);
      const base = await p.send('Page.captureScreenshot', { format: 'png' }, 30_000);
      if (shotsDir) { mkdirSync(shotsDir, { recursive: true }); writeFileSync(join(shotsDir, 'etat-00.png'), Buffer.from(base.data, 'base64')); }
      states.push({ label: 'Ouverture', path: [], screen: screenFor(screens, await p.eval(VISIBLE_SCREENS).catch(() => [])), file: shotsDir ? 'etat-00.png' : null, hash: createHash('sha1').update(base.data).digest('hex'), problems: [] });

      // 3. Parcours : on joue le prototype.
      if (walk) {
        const seen = new Set([states[0].hash]);
        // Un même problème vu à l'ouverture n'est pas répété à chaque état.
        const sig = x => `${x.code}|${JSON.stringify(x.details || [])}`;
        const known = new Set(problems.map(sig));
        const candidates = await p.eval(`(${inPageNavCandidates})(${JSON.stringify({ screens })})`).catch(() => []);
        const queue = candidates.slice(0, 20).map(c => [c]);
        while (queue.length && states.length < maxStates) {
          const path = queue.shift();
          await load();
          blockingFrom(null);
          let ok = true;
          for (const step of path) {
            await p.eval(`(${inPageNavCandidates})(${JSON.stringify({ screens })})`).catch(() => []);
            const clicked = await p.eval(`(() => { const el = [...document.querySelectorAll('[data-gd-walk]')].find(e => (e.getAttribute('aria-label') || e.innerText || e.title || e.getAttribute('data-screen-target') || e.getAttribute('data-target') || e.getAttribute('data-go') || e.getAttribute('href') || '').trim().replace(/\\s+/g, ' ').slice(0, 40) === ${JSON.stringify(step.label)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`).catch(() => false);
            if (!clicked) { ok = false; break; }
            await sleep(700);
            await p.eval(SETTLE, 10_000).catch(() => {});
          }
          if (!ok) continue;
          const shot = await p.send('Page.captureScreenshot', { format: 'png' }, 30_000);
          const hash = createHash('sha1').update(shot.data).digest('hex');
          if (seen.has(hash)) continue;
          seen.add(hash);
          const label = path.map(s => s.label).join(' → ');
          const where = `après « ${label} »`;
          const st2 = await p.eval(`(${inPageState})()`).catch(() => null);
          const found = [...blockingFrom(st2, where), ...(await appChecks(where)).out].filter(x => { const k = sig(x); if (known.has(k)) return false; known.add(k); return true; });
          const n = String(states.length).padStart(2, '0');
          if (shotsDir) writeFileSync(join(shotsDir, `etat-${n}.png`), Buffer.from(shot.data, 'base64'));
          const shownNow = await p.eval(VISIBLE_SCREENS).catch(() => []);
          states.push({ label, path: path.map(s => s.label), screen: screenFor(screens, shownNow) || path.at(-1).screen || '', file: shotsDir ? `etat-${n}.png` : null, hash, problems: found });
          problems.push(...found);
          log(`  • état ${states.length - 1} : ${label}${found.length ? ` (${found.length} problème(s))` : ''}`);
          // Profondeur 2 : depuis cet état, ce qui vient d'apparaître (fiche, tiroir, lecteur…).
          if (path.length < 2) {
            const next = await p.eval(`(${inPageNavCandidates})(${JSON.stringify({ screens })})`).catch(() => []);
            const first = new Set(candidates.map(c => c.label));
            for (const c of next.filter(c => !first.has(c.label)).slice(0, 4)) queue.push([...path, c]);
          }
        }
        const reached = new Set(states.map(s => s.screen).filter(Boolean));
        info.screensReached = [...reached];
        info.screensMissing = screens.map(s => s.name).filter(n => !reached.has(n));
        if (screens.length && info.screensMissing.length) problems.push({ level: 'avertissement', code: 'parcours', message: `${info.screensMissing.length} écran(s) de parcours.md jamais atteint(s) en jouant le prototype`, details: info.screensMissing });
      }

      // 4. prefers-reduced-motion : le réglage est-il vraiment respecté ?
      if (r.motion.animated || r.motion.declared) {
        await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }).catch(() => {});
        await load();
        blockingFrom(null);
        const still = await p.eval(`(${inPageReducedMotion})()`).catch(() => []);
        if (still.length) problems.push({ level: 'erreur', code: 'reduced-motion', message: `${still.length} animation(s) tournent encore avec prefers-reduced-motion: reduce`, details: still.slice(0, 6).map(a => `${a.name} sur ${a.target} (${a.infinite ? 'en boucle' : `${Math.round(a.duration)} ms`})`) });
        else if (!r.motion.declared) problems.push({ level: 'avertissement', code: 'reduced-motion', message: 'Des animations ou transitions sans règle @media (prefers-reduced-motion)' });
      }

      // 5. Moments signature : le fallback reduced-motion est joué (déclencheur cliqué, rien ne doit se déplacer).
      const hasSig = await p.eval(`!!document.querySelector('[data-signature],[data-signature-trigger]')`).catch(() => false);
      if (hasSig || signatures.length) {
        await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }).catch(() => {});
        await load();
        blockingFrom(null);
        // Le moment vit souvent dans un écran atteint par navigation (lecteur, fiche) : on le cherche
        // en jouant le prototype (2 niveaux, 20 clics au plus) avant de conclure qu'il n'est pas marqué.
        const hasTrigger = () => p.eval(`!!document.querySelector('[data-signature-trigger]')`).catch(() => false);
        const clickLabel = label => p.eval(`(() => { const el = [...document.querySelectorAll('[data-gd-walk]')].find(e => (e.getAttribute('aria-label') || e.innerText || e.title || e.getAttribute('data-screen-target') || e.getAttribute('data-target') || e.getAttribute('data-go') || e.getAttribute('href') || '').trim().replace(/\\s+/g, ' ').slice(0, 40) === ${JSON.stringify(label)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`).catch(() => false);
        const cands = () => p.eval(`(${inPageNavCandidates})(${JSON.stringify({ screens })})`).catch(() => []);
        const playPath = async path => { await load(); blockingFrom(null); for (const step of path) { await cands(); if (!(await clickLabel(step.label))) return false; await sleep(700); } return true; };
        let sigPath = [];
        if (signatures.length && !(await hasTrigger())) {
          sigPath = null;
          const first = await cands();
          let tries = 0;
          search: for (const c of first.slice(0, 12)) {
            if (++tries > 20) break;
            if (!(await playPath([c]))) continue;
            if (await hasTrigger()) { sigPath = [c]; break; }
            const next = (await cands()).filter(x => !first.some(f => f.label === x.label)).slice(0, 4);
            for (const d of next) {
              if (++tries > 20) break search;
              if (!(await playPath([c, d]))) continue;
              if (await hasTrigger()) { sigPath = [c, d]; break search; }
            }
          }
          if (!sigPath) { await load(); blockingFrom(null); }
        }
        const sig = await p.eval(`(${inPageSignatureReduced})()`, 60_000).catch(e => ({ marked: [], triggers: [], moved: [], error: e.message }));
        if (sigPath?.length) info.signaturePath = sigPath.map(x => x.label);
        if (sig.error) problems.push({ level: 'avertissement', code: 'signature', message: `Moment signature non joué : ${sig.error}` });
        problems.push(...signatureProblems(sig, signatures));
        const missing = signatures.filter(s => !sig.marked.includes(s.id));
        if (missing.length) problems.push({ level: 'avertissement', code: 'signature-non-jouee', message: `${missing.length} moment(s) spécifié(s) introuvable(s) en jouant le prototype (data-signature, data-signature-trigger) : ${missing.map(s => s.id).join(', ')}` });
        info.signatures = { marked: sig.marked, played: sig.triggers };
      }

      // 6. Cas limites marqués (data-cas) : l'intitulé long ne déborde pas, vide et erreur disent quoi faire.
      await p.send('Emulation.setEmulatedMedia', { features: [] }).catch(() => {});
      const cas = await p.eval(`(${inPageCases})()`).catch(() => null);
      if (cas) { info.cas = cas.found; problems.push(...cas.problems); }
    }

    // 7. Flux UX (design/ux.json) : chaque besoin est joué, geste par geste, dans son contexte d'usage.
    if (ux?.flux?.length) {
      log(`→ Flux UX (${ux.flux.length}) :`);
      const loadAt = async u => { await goto(p, u, { waitMs: 300, timeoutMs: 45_000 }); await p.eval(SETTLE, 20_000).catch(() => {}); await sleep(400); blockingFrom(null); };
      const r = await playFlows(p, { url, ux, load: loadAt, sleep, settle: SETTLE, mobile, log });
      problems.push(...r.problems);
      info.ux = r.runs;
    }
  } finally { await browser.close(); }
  const blocking = problems.filter(x => x.level === 'bloquant');
  return { ok: !blocking.length, blocking, problems, states, info };
}

/**
 * Cas limites marqués data-cas="titre-long|vide|erreur". Les éléments cachés (autre écran, état non affiché)
 * sont rendus visibles le temps de la mesure. Renvoie { found, problems }.
 */
const inPageCases = () => {
  const found = {}, problems = [];
  const show = el => { const undo = []; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || e.hidden) { undo.push([e, e.getAttribute('style'), e.hidden]); e.hidden = false; e.style.setProperty('display', e.tagName === 'SPAN' ? 'inline' : 'block', 'important'); } if (cs.visibility === 'hidden') { undo.push([e, e.getAttribute('style'), e.hidden]); e.style.setProperty('visibility', 'visible', 'important'); } } return () => { for (const [e, st, h] of undo.reverse()) { if (st === null) e.removeAttribute('style'); else e.setAttribute('style', st); e.hidden = h; } }; };
  for (const el of document.querySelectorAll('[data-cas]')) {
    const kind = el.getAttribute('data-cas');
    found[kind] = (found[kind] || 0) + 1;
    const undo = show(el);
    // Contenu dynamique : data-cas-texte donne l'intitulé le plus long des vraies données, injecté le temps de la mesure.
    const forced = el.getAttribute('data-cas-texte');
    const saved = forced ? el.innerHTML : null;
    if (forced) el.textContent = forced;
    const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
    if (kind === 'titre-long') {
      if (text.length < 30) problems.push({ level: 'avertissement', code: 'cas-limite', message: `Intitulé long court (${text.length} caractères) : est-ce vraiment le plus long de tes données réelles ? (data-cas-texte="…" pour l'injecter)`, details: [text.slice(0, 80)] });
      const cs = getComputedStyle(el);
      const clipped = el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll';
      const r = el.getBoundingClientRect();
      const out = r.right > innerWidth + 1 || r.left < -1;
      const clamped = cs.webkitLineClamp && cs.webkitLineClamp !== 'none';
      if (clipped || out) problems.push({ level: 'erreur', code: 'cas-limite', message: `L'intitulé long déborde${clamped ? ' malgré line-clamp' : ''} : coupure muette ou sortie d'écran`, details: [text.slice(0, 80)] });
    } else if (kind === 'vide' || kind === 'erreur') {
      const action = el.querySelector('button, a[href], [role=button]');
      if (text.length < 20) problems.push({ level: 'erreur', code: 'cas-limite', message: `État ${kind} sans phrase utile (${text.length} caractères)` });
      if (!action && kind === 'vide') problems.push({ level: 'avertissement', code: 'cas-limite', message: 'État vide sans action pour en sortir' });
      if (kind === 'erreur' && !action && !el.closest('[role=alert],[aria-live]') && !el.querySelector('[role=alert],[aria-live]')) problems.push({ level: 'erreur', code: 'cas-limite', message: 'Erreur ni annoncée (role="alert" / aria-live) ni rattrapable (bouton)' });
    }
    if (forced) el.innerHTML = saved;
    undo();
  }
  return { found, problems };
};

/** Contrôle d'un fichier HTML (ses voisins servis avec lui, /tokens.css et /design/… depuis le dossier design). */
export async function checkFile(file, { design, ...opts } = {}) {
  if (!findBrowser()) throw new Error('Aucun navigateur Chrome, Edge ou Chromium trouvé : impossible de contrôler le rendu (définis GETDESIGN_BROWSER).');
  const abs = resolve(file);
  if (!existsSync(abs)) throw new Error(`Fichier introuvable : ${file}`);
  const srv = await serveForCheck({ root: dirname(abs), design });
  if (design && !opts.signatures) opts.signatures = readSignatures(design);
  if (design && opts.ux === undefined && (opts.walk || opts.uxOnly)) opts.ux = readUx(design);
  try { return await checkUrl(`${srv.url}/${encodeURIComponent(basename(abs))}`, opts); }
  finally { await srv.close(); }
}

/** Texte lisible d'un rapport de contrôle. */
export function formatCheck(r, { title = '' } = {}) {
  const icon = { bloquant: '✖', erreur: '⚠', avertissement: '·' };
  const lines = [];
  if (title) lines.push(title);
  if (!r.problems.length) lines.push('✓ Aucun problème : la page se charge proprement et se comporte comme une app.');
  for (const x of r.problems) {
    lines.push(`${icon[x.level] || '-'} [${x.level}] ${x.message}`);
    for (const d of x.details || []) lines.push(`    - ${d}`);
  }
  if (r.states?.length > 1) lines.push(`\n${r.states.length} état(s) joué(s) : ${r.states.map(s => s.label).join(' · ')}`);
  if (r.info?.ux?.length) lines.push(`\nFlux UX : ${r.info.ux.map(u => `${u.ok ? '✓' : '✖'} ${u.nom} ${u.gestes}/${u.budget} geste(s)`).join(' · ')}`);
  return lines.join('\n');
}

export const checkCounts = r => ({ bloquant: r.problems.filter(x => x.level === 'bloquant').length, erreur: r.problems.filter(x => x.level === 'erreur').length, avertissement: r.problems.filter(x => x.level === 'avertissement').length });

/* ---------- Fichiers voisins (data/, images, sons…) ---------- */

const RELATIVE_REFS = [
  /\b(?:src|href|poster|data-src|srcset)\s*=\s*["']([^"'#?]+)/gi,
  /url\(\s*["']?([^"')#?]+)/gi,
  /["'`](?:\.\/)?([\w.-]+\/[^"'`\s?#]*)["'`]/g,
  /["'`](?:\.\/)?([\w.-]+\.(?:json|csv|txt|mp3|m4a|ogg|wav|mp4|webm|png|jpe?g|webp|avif|gif|svg|js|mjs|css|woff2?|ttf))["'`]/gi,
];
const dirSize = (p, cap) => { let n = 0; const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { if (n > cap) return; const q = join(d, e.name); if (e.isDirectory()) walk(q); else n += statSync(q).size; } }; walk(p); return n; };

/** Dossiers et fichiers voisins qu'un HTML charge par un chemin relatif (premier segment : data/, img/, audio.mp3…). */
export function neighborRefs(html, srcDir) {
  const names = new Set();
  for (const re of RELATIVE_REFS) for (const m of String(html).matchAll(re)) {
    const ref = m[1].trim().replace(/^\.\//, '');
    if (!ref || /^(https?:|\/\/|\/|data:|blob:|mailto:|tel:|javascript:|#|\.\.)/i.test(ref)) continue;
    const first = ref.split(/[\/\\]/)[0];
    if (!first || first.includes('${') || first === '.' ) continue;
    if (existsSync(join(srcDir, first))) names.add(first);
  }
  return [...names];
}

/**
 * Copie à côté du rendu enregistré les fichiers voisins qu'il charge (sinon la version du Studio est cassée :
 * le HTML seul ne trouve plus data/). Ignore node_modules, .git et ce qui dépasse 200 Mo.
 */
export function copyNeighbors(htmlFile, destDir, { log = () => {}, capMb = 200 } = {}) {
  const src = dirname(resolve(htmlFile));
  const copied = [];
  for (const name of neighborRefs(readFileSync(htmlFile, 'utf8'), src)) {
    if (/^(node_modules|\.git)$/.test(name) || resolve(src, name) === resolve(htmlFile)) continue;
    const from = join(src, name), to = join(destDir, name);
    if (resolve(from) === resolve(to)) continue;
    const isDir = statSync(from).isDirectory();
    if (isDir && dirSize(from, capMb * 1e6) > capMb * 1e6) { log(`⚠ ${name}/ dépasse ${capMb} Mo : non copié (le rendu enregistré ne le trouvera pas)`); continue; }
    cpSync(from, to, { recursive: true, force: true, filter: p => !/[\/\\](node_modules|\.git)([\/\\]|$)/.test(p) });
    copied.push(isDir ? `${name}/` : name);
  }
  if (copied.length) log(`✓ Fichiers voisins embarqués : ${copied.join(', ')}`);
  return copied;
}
