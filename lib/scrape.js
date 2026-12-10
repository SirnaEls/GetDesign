// Scraping d'une référence : ce qu'un designer regarderait en ouvrant le site, mesuré.
// Un vrai Chrome headless charge la page, la parcourt comme un visiteur (les animations au scroll se
// déclenchent), puis relève :
//   - captures : héros desktop et mobile, chaque grande section (pour en tirer des composants),
//   - typographie : familles réellement rendues, échelle (tailles, graisses, interlignage, interlettrage),
//   - couleurs : fonds pondérés par surface, textes pondérés par quantité, accents,
//   - forme : rayons, ombres, espacements, largeur de contenu, grilles,
//   - mouvement : transitions et animations (durées, courbes), keyframes, bibliothèques (GSAP, Lenis,
//     Three.js, Lottie, Rive…), scroll fluide, effets (blend modes, clip-path, sticky, curseur…),
//   - matière : images, vidéos, canvas WebGL, SVG, textures.
// On s'inspire des structures et des principes ; on ne copie ni le code ni les visuels.
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from './cdp.js';

const DESKTOP = { width: 1440, height: 900, mobile: false };
const MOBILE = { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 };
export const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Bannières cookies : on clique « accepter » (ou on retire la bannière) pour voir le site.
const DISMISS = `(() => {
  const words = /^(accept|accept all|accepter|tout accepter|j'accepte|agree|i agree|ok|got it|allow all|autoriser|continuer|d'accord|allow cookies)$/i;
  let n = 0;
  for (const b of document.querySelectorAll('button, a[role=button], [role=button], input[type=button]')) {
    const t = (b.innerText || b.value || '').trim();
    if (t.length < 30 && words.test(t)) { try { b.click(); n++; } catch {} }
  }
  const words2 = /cookie|consent|gdpr|rgpd|privacy|confidentialit|newsletter|subscribe|abonne|livraison|shipping|free delivery|promo|download (the|our) app|t[ée]l[ée]charge(z)? l'app/i;
  for (const el of document.querySelectorAll('[id*=cookie i], [class*=cookie i], [id*=consent i], [class*=consent i], #onetrust-banner-sdk, #onetrust-consent-sdk, #CybotCookiebotDialog, #usercentrics-root, .fc-consent-root, [aria-modal=true], [role=dialog], [role=alertdialog]')) {
    const s = getComputedStyle(el); if (s.position === 'fixed' || s.position === 'sticky' || el.matches('[aria-modal=true], [role=dialog], [role=alertdialog]')) { el.remove(); n++; }
  }
  // Bandeaux et voiles fixes : on retire ceux qui parlent de cookies, de promo, de livraison, ou qui couvrent la page.
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    const r = el.getBoundingClientRect();
    const cover = r.width * r.height > innerWidth * innerHeight * 0.5 && Number(s.zIndex) > 10 && (parseFloat(s.opacity) < 1 || /rgba\\(0, 0, 0, 0\\.[3-9]/.test(s.backgroundColor));
    if (cover || (r.height < innerHeight * 0.4 && words2.test(el.innerText || ''))) { el.remove(); n++; }
  }
  document.documentElement.style.overflow = ''; document.body.style.overflow = '';
  return n;
})()`;

// Sections : blocs pleine largeur de premier niveau, assez hauts pour être un « moment » de la page.
const SECTIONS = `(() => {
  const vw = innerWidth, vh = innerHeight, out = [];
  const big = el => { const r = el.getBoundingClientRect(); return r.width >= vw * 0.85 && r.height >= 160; };
  const walk = (el, depth) => {
    for (const c of el.children) {
      if (out.length >= 14) return;
      const s = getComputedStyle(c);
      if (s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed' || ['SCRIPT','STYLE','NOSCRIPT','svg'].includes(c.tagName)) continue;
      if (!big(c)) continue;
      const r = c.getBoundingClientRect();
      const bigKids = [...c.children].filter(big);
      if (depth < 6 && (r.height > vh * 2.2 || bigKids.length >= 2) && bigKids.length >= 1) { walk(c, depth + 1); continue; }
      const top = r.top + scrollY;
      if (out.some(o => Math.abs(o.top - top) < 40)) continue;
      const h = c.querySelector('h1,h2,h3,[class*=title i]');
      out.push({ top: Math.round(top), height: Math.round(r.height), tag: c.tagName.toLowerCase(), cls: String(c.className?.baseVal ?? c.className ?? '').slice(0, 80),
        heading: (h?.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 90) });
    }
  };
  walk(document.body, 0);
  return out.sort((a, b) => a.top - b.top);
})()`;

// Relevé principal (exécuté dans la page). Tout est borné : une page lourde ne doit pas bloquer.
export const EXTRACT = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const all = [document.body, ...document.querySelectorAll('body *')].slice(0, 8000);
  const hex = c => { const m = String(c).match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); if (a < 0.35) return null; return '#' + [r, g, b].map(x => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const sat = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
  const visible = (el, s, r) => r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  const bump = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
  const top = (m, n, f = x => x) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => f(k, v));
  const fam = s => { const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim(); return /^(font|f)[-_]?\\d+$|^[a-f0-9]{8,}$/i.test(f) ? 'police au nom masqué (' + f + ')' : f; };

  const typo = new Map(), fams = new Map(), bg = new Map(), fg = new Map(), accents = new Map(), radii = new Map(), shadows = new Map(), pads = new Map(), gaps = new Map();
  const transitions = new Map(), effects = {}, gradients = [];
  let textChars = 0;
  const eff = (k, v) => { (effects[k] ||= { n: 0, ex: [] }).n++; if (v && effects[k].ex.length < 3 && !effects[k].ex.includes(v)) effects[k].ex.push(v); };

  for (const el of all) {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (!visible(el, s, r)) continue;
    const area = Math.min(r.width, vw) * Math.min(r.height, vh * 3);
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim();
    if (own.length > 1) {
      const f = fam(s); textChars += own.length; bump(fams, f, own.length);
      const size = parseFloat(s.fontSize);
      const key = [f, Math.round(size), s.fontWeight, s.fontStyle, s.textTransform].join('|');
      const t = typo.get(key) || { family: f, size: Math.round(size * 10) / 10, weight: s.fontWeight, style: s.fontStyle, transform: s.textTransform,
        lineHeight: s.lineHeight === 'normal' ? 'normal' : Math.round(parseFloat(s.lineHeight) / size * 100) / 100,
        letterSpacing: s.letterSpacing === 'normal' ? '0' : (Math.round(parseFloat(s.letterSpacing) / size * 1000) / 1000) + 'em', chars: 0, tags: [], sample: '' };
      t.chars += own.length; const tag = el.tagName.toLowerCase(); if (!t.tags.includes(tag) && t.tags.length < 4) t.tags.push(tag);
      if (t.sample.length < 24 && own.length > t.sample.length) t.sample = own.slice(0, 70);
      typo.set(key, t);
      const c = hex(s.color); if (c) bump(fg, c, own.length);
      if (s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text') eff('texte rempli (background-clip: text)', s.backgroundImage.slice(0, 80));
      if (s.writingMode && s.writingMode !== 'horizontal-tb') eff('texte vertical', s.writingMode);
      if (size > 72) eff('typo géante (> 72 px)', Math.round(size) + 'px ' + f);
      if (s.webkitTextStrokeWidth && parseFloat(s.webkitTextStrokeWidth) > 0) eff('texte en contour', s.webkitTextStrokeWidth);
    }
    const b = hex(s.backgroundColor); if (b) bump(bg, b, area);
    if (b && sat(b) > 0.35 && (el.matches('a,button,[role=button],input[type=submit]') || area < 40000)) bump(accents, b, 1);
    if (/gradient/.test(s.backgroundImage) && gradients.length < 6) gradients.push(s.backgroundImage.slice(0, 160));
    if (/url\\(/.test(s.backgroundImage) && /noise|grain|texture|paper/i.test(s.backgroundImage)) eff('texture (grain, papier)', s.backgroundImage.slice(0, 100));
    if (s.borderRadius !== '0px' && (b || s.borderStyle !== 'none' || el.tagName === 'IMG')) { const rv = parseFloat(s.borderRadius); bump(radii, rv >= 500 ? 'pilule (rayon ≥ moitié de la hauteur)' : s.borderRadius.split(' ')[0]); }
    if (s.boxShadow !== 'none') bump(shadows, s.boxShadow.slice(0, 120));
    if (r.width > vw * 0.5 && /^(SECTION|DIV|MAIN|ARTICLE|HEADER|FOOTER)$/.test(el.tagName)) { const p = parseFloat(s.paddingTop); if (p >= 24) bump(pads, Math.round(p) + 'px'); }
    if ((s.display.includes('flex') || s.display.includes('grid')) && s.gap && s.gap !== 'normal' && s.gap !== '0px') bump(gaps, s.gap.split(' ')[0]);
    if (s.transitionDuration && s.transitionDuration !== '0s') {
      const d = s.transitionDuration.split(',')[0].trim(), e = s.transitionTimingFunction.split(/,(?![^(]*\\))/)[0].trim(), p = s.transitionProperty.split(',').slice(0, 3).join(',');
      bump(transitions, p + ' · ' + d + ' · ' + e);
    }
    if (s.mixBlendMode !== 'normal') eff('mix-blend-mode', s.mixBlendMode);
    if (s.backdropFilter && s.backdropFilter !== 'none') eff('backdrop-filter', s.backdropFilter);
    if (s.clipPath && s.clipPath !== 'none') eff('clip-path', s.clipPath.slice(0, 60));
    if ((s.maskImage || s.webkitMaskImage || 'none') !== 'none') eff('masque (mask-image)', (s.maskImage || s.webkitMaskImage).slice(0, 60));
    if (s.filter && s.filter !== 'none') eff('filter', s.filter.slice(0, 60));
    if (s.position === 'sticky') eff('position sticky', el.tagName.toLowerCase());
    if (s.position === 'fixed' && r.height > vh * 0.9) eff('calque plein écran fixe', el.tagName.toLowerCase());
    if (s.objectFit && s.objectFit !== 'fill' && el.tagName === 'IMG') eff('object-fit', s.objectFit);
    if (s.transform !== 'none' && /matrix\\((?!1, 0, 0, 1)/.test(s.transform)) eff('éléments transformés (rotation, échelle)', '');
    if (s.cursor && /url\\(|none/.test(s.cursor)) eff('curseur personnalisé', s.cursor.slice(0, 40));
    if (s.scrollSnapType && s.scrollSnapType !== 'none') eff('scroll-snap', s.scrollSnapType);
    if (s.animationTimeline && s.animationTimeline !== 'auto') eff('animation liée au scroll (CSS)', s.animationTimeline);
    if (s.columnCount && s.columnCount !== 'auto') eff('colonnes de texte', s.columnCount);
  }

  // Animations en cours (CSS et Web Animations)
  const anims = new Map();
  try {
    for (const a of document.getAnimations().slice(0, 300)) {
      const t = a.effect?.getTiming?.() || {};
      const name = a.animationName || (a.transitionProperty ? 'transition ' + a.transitionProperty : a.id || 'Web Animation');
      let ease = t.easing || 'linear'; if (ease === 'linear') { try { ease = a.effect.getKeyframes().find(k => k.easing && k.easing !== 'linear')?.easing || ease; } catch {} }
      bump(anims, name + ' · ' + Math.round(Number(t.duration) || 0) + 'ms · ' + ease + (t.iterations === Infinity ? ' · en boucle' : ''));
    }
  } catch {}
  const keyframes = [], fontFaces = [], sheets = { total: 0, blocked: 0 };
  let scrollTimeline = false, viewTransitions = false, hasReducedMotion = false;
  for (const sh of document.styleSheets) {
    sheets.total++;
    let rules; try { rules = sh.cssRules; } catch { sheets.blocked++; continue; }
    const visit = list => { for (const r of list) {
      if (r.type === 7 && keyframes.length < 30) keyframes.push(r.name);
      else if (r.type === 5 && fontFaces.length < 30) fontFaces.push({ family: r.style.getPropertyValue('font-family').replace(/["']/g, '').trim(), weight: r.style.getPropertyValue('font-weight'), src: (r.style.getPropertyValue('src').match(/url\\(["']?([^"')]+)/) || [])[1] || '' });
      else if (r.cssRules) { if (r.type === 4 && /prefers-reduced-motion/.test(r.conditionText || r.media?.mediaText || '')) hasReducedMotion = true; visit(r.cssRules); }
      if (r.cssText && /animation-timeline|view-timeline|scroll-timeline/.test(r.cssText)) scrollTimeline = true;
      if (r.cssText && /view-transition/.test(r.cssText)) viewTransitions = true;
    } };
    try { visit(rules); } catch {}
  }
  let loadedFonts = [];
  try { loadedFonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '') + ' ' + f.weight + (f.style !== 'normal' ? ' ' + f.style : '')).filter((x, i, a) => a.indexOf(x) === i).slice(0, 20); } catch {}

  // Bibliothèques et techniques
  const scripts = [...document.scripts].map(s => s.src).filter(Boolean);
  const html = document.documentElement;
  const has = (cond, name) => cond ? name : null;
  const canvases = [...document.querySelectorAll('canvas')].filter(c => c.width * c.height > 40000);
  const libs = [
    has(window.gsap || scripts.some(s => /gsap|greensock|TweenMax/i.test(s)), 'GSAP'),
    has(window.ScrollTrigger || scripts.some(s => /ScrollTrigger/i.test(s)), 'GSAP ScrollTrigger'),
    has(window.SplitText || document.querySelector('[class*=split-line i], [class*=splittext i]'), 'découpage de texte (SplitText)'),
    has(window.Lenis || window.lenis || html.classList.contains('lenis') || scripts.some(s => /lenis/i.test(s)), 'Lenis (scroll fluide)'),
    has(window.LocomotiveScroll || html.classList.contains('has-scroll-smooth') || document.querySelector('[data-scroll-container]'), 'Locomotive Scroll'),
    has(window.THREE || scripts.some(s => /three(\\.module)?(\\.min)?\\.js/i.test(s)), 'Three.js'),
    has(window.PIXI || scripts.some(s => /pixi/i.test(s)), 'PixiJS'),
    has(window.Matter || scripts.some(s => /matter(\\.min)?\\.js/i.test(s)), 'Matter.js (physique)'),
    has(document.querySelector('spline-viewer') || scripts.some(s => /splinetool|spline/i.test(s)), 'Spline (3D)'),
    has(window.lottie || window.bodymovin || document.querySelector('lottie-player, dotlottie-player, dotlottie-wc') || scripts.some(s => /lottie/i.test(s)), 'Lottie'),
    has(window.rive || scripts.some(s => /rive/i.test(s)), 'Rive'),
    has(document.querySelector('[data-barba]') || window.barba, 'Barba.js (transitions de page)'),
    has(document.querySelector('#swup') || window.swup, 'Swup (transitions de page)'),
    has(document.querySelector('[data-framer-name], [data-framer-component-type]') || /framer/i.test(document.querySelector('meta[name=generator]')?.content || ''), 'Framer'),
    has(html.dataset.wfPage || html.dataset.wfSite, 'Webflow'),
    has(window.__NEXT_DATA__ || document.querySelector('#__next'), 'Next.js'),
    has(window.Swiper || document.querySelector('.swiper'), 'Swiper (carrousel)'),
    has(window.Flip || scripts.some(s => /Flip/i.test(s)), 'GSAP Flip'),
    has(window.Motion || scripts.some(s => /framer-motion|motion\\.dev|\\/motion@/i.test(s)), 'Motion (framer-motion)'),
    has(canvases.length, canvases.length + ' canvas (WebGL ou 2D)'),
    has(scrollTimeline, 'animations liées au scroll (CSS scroll-timeline)'),
    has(viewTransitions, 'View Transitions API'),
  ].filter(Boolean);

  const imgs = [...document.images].filter(i => i.getBoundingClientRect().width > 80);
  const videos = [...document.querySelectorAll('video')];
  const svgs = document.querySelectorAll('svg').length;
  const contentWidths = new Map();
  for (const el of all.slice(0, 3000)) { const s = getComputedStyle(el); if (s.maxWidth && s.maxWidth !== 'none' && /px$/.test(s.maxWidth)) { const w = parseFloat(s.maxWidth); if (w >= 480 && w <= 2400) bump(contentWidths, Math.round(w) + 'px'); } }
  const grids = new Map();
  for (const el of all.slice(0, 4000)) { const s = getComputedStyle(el); if (s.display.includes('grid') && s.gridTemplateColumns && s.gridTemplateColumns !== 'none') bump(grids, s.gridTemplateColumns.split(' ').length + ' colonnes'); }

  const scale = [...typo.values()].filter(t => t.chars > 3).sort((a, b) => b.size - a.size);
  const bySize = []; for (const t of scale) if (!bySize.some(x => x.family === t.family && Math.abs(x.size - t.size) < 1 && x.weight === t.weight)) bySize.push(t);
  return {
    title: document.title.slice(0, 140), description: (document.querySelector('meta[name=description], meta[property="og:description"]')?.content || '').slice(0, 300),
    lang: html.lang || '', themeColor: document.querySelector('meta[name=theme-color]')?.content || '',
    generator: document.querySelector('meta[name=generator]')?.content || '',
    page: { height: document.documentElement.scrollHeight, viewport: [vw, vh] },
    typography: {
      families: top(fams, 6, (f, n) => ({ family: f, share: Math.round(n / Math.max(textChars, 1) * 100) })),
      scale: bySize.slice(0, 14).map(({ chars, ...t }) => t), loaded: loadedFonts,
      faces: fontFaces.filter((f, i, a) => a.findIndex(x => x.family === f.family) === i).slice(0, 10).map(f => ({ family: f.family, host: (() => { try { return new URL(f.src, location.href).hostname; } catch { return ''; } })() })),
    },
    colors: {
      backgrounds: top(bg, 6, (h, n) => ({ hex: h, share: n })), text: top(fg, 5, (h, n) => ({ hex: h, share: n })), accents: top(accents, 4, h => h), gradients,
    },
    shape: { radii: top(radii, 5, (k, n) => k + ' ×' + n), shadows: top(shadows, 3, (k, n) => k + ' ×' + n), sectionPadding: top(pads, 4, (k, n) => k + ' ×' + n), gaps: top(gaps, 5, (k, n) => k + ' ×' + n), contentWidth: top(contentWidths, 3, (k, n) => k + ' ×' + n), grids: top(grids, 4, (k, n) => k + ' ×' + n) },
    motion: { transitions: top(transitions, 8, (k, n) => k + ' ×' + n), animations: top(anims, 10, (k, n) => k + ' ×' + n), keyframes: [...new Set(keyframes)].slice(0, 20), libraries: libs, reducedMotion: hasReducedMotion, stylesheetsBlocked: sheets.blocked + '/' + sheets.total },
    effects: Object.entries(effects).sort((a, b) => b[1].n - a[1].n).slice(0, 14).map(([k, v]) => ({ effect: k, count: v.n, examples: v.ex })),
    media: { images: imgs.length, videos: videos.length, autoplayVideos: videos.filter(v => v.autoplay || v.muted).length, svgs, canvases: canvases.length,
      aspect: [...new Set(imgs.slice(0, 40).map(i => { const r = i.getBoundingClientRect(); const a = r.width / r.height; return a > 1.9 ? 'très large' : a > 1.2 ? 'paysage' : a > 0.85 ? 'carré' : 'portrait'; }))] },
  };
})()`;

// Attend les polices et les images visibles (sinon : zones noires, fausses couleurs dominantes).
export const SETTLE = `(async () => {
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))]); } catch {}
  const imgs = [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > -200 && r.top < innerHeight + 200; });
  for (const i of imgs) { i.loading = 'eager'; }
  await Promise.race([Promise.all(imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 5000))]);
  return imgs.length;
})()`;

// Page de blocage (anti-robot, erreur, limite de débit) : ses mesures ne disent rien du site.
const BLOCKED = `(() => {
  const status = performance.getEntriesByType('navigation')[0]?.responseStatus || 0;
  const title = document.title || '';
  const text = (document.body?.innerText || '').slice(0, 3000);
  const re = /just a moment|un instant|attention required|verify you are (a )?human|v[ée]rifi(cation|ez) que vous|checking (if the site connection|your browser)|access (is )?(temporarily )?(denied|blocked)|your access is temporarily blocked|request blocked|too many requests|are you a robot|captcha|enable javascript and cookies|ddos protection|pardon our interruption/i;
  if (status >= 400) return 'HTTP ' + status + (title ? ' (' + title.slice(0, 60) + ')' : '');
  if (re.test(title) || (text.length < 1500 && re.test(text))) return 'page de blocage : ' + (title || text.slice(0, 80)).replace(/\\s+/g, ' ').slice(0, 80);
  if (document.querySelector('#challenge-form, #cf-challenge-running, .cf-browser-verification, iframe[src*="challenges.cloudflare"], iframe[src*="captcha"]')) return 'défi anti-robot (Cloudflare ou captcha)';
  if (/^(404|not found|page (introuvable|not found)|erreur 404)/i.test(title.trim())) return 'page introuvable (404)';
  return '';
})()`;

export class BlockedError extends Error { constructor(msg) { super(msg); this.kind = 'blocked'; } }

export async function setViewport(p, vp) {
  await p.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.deviceScaleFactor || 1, mobile: !!vp.mobile });
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: !!vp.mobile }).catch(() => {});
  if (vp.mobile) await p.send('Emulation.setUserAgentOverride', { userAgent: IPHONE_UA }).catch(() => {});
}

export async function goto(p, url, { waitMs = 2500, timeoutMs = 35_000 } = {}) {
  const loaded = p.waitFor('Page.loadEventFired', timeoutMs);
  const nav = await p.send('Page.navigate', { url }, timeoutMs);
  if (nav.errorText) throw new Error(`Navigation impossible : ${nav.errorText}`);
  await loaded;
  await sleep(waitMs);
}

async function shoot(p, file, { clip, quality = 82 } = {}) {
  const r = await p.send('Page.captureScreenshot', { format: 'jpeg', quality, ...(clip ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true } : {}) }, 30_000);
  writeFileSync(file, Buffer.from(r.data, 'base64'));
  return file;
}

/** Parcourt la page de haut en bas, comme un visiteur : déclenche lazy-load et animations au scroll. */
async function scrollThrough(p, { step = 0.8, pause = 280, max = 40 } = {}) {
  const h = Number(await p.eval('document.documentElement.scrollHeight')) || 0;
  const vh = Number(await p.eval('innerHeight')) || 900;
  let y = 0, n = 0;
  while (y < h && n++ < max) { y += vh * step; await p.eval(`window.scrollTo(0, ${Math.round(y)})`); await sleep(pause); }
  await p.eval('window.scrollTo(0, 0)'); await sleep(600);
}

/**
 * Scrape une page : captures + relevé. Écrit les images dans outDir et renvoie le relevé (snapshot).
 * @param {string} url
 * @param {{outDir: string, mobile?: boolean, sections?: number, log?: Function}} opts
 */
export async function scrapePage(url, { outDir, mobile = true, sections = 8, log = () => {} } = {}) {
  mkdirSync(outDir, { recursive: true });
  const browser = await launchBrowser();
  const shots = [];
  try {
    const p = await browser.page();
    await setViewport(p, DESKTOP);
    log(`→ ${url}`);
    await goto(p, url);
    const blocked = await p.eval(BLOCKED).catch(() => '');
    if (blocked) throw new BlockedError(`${url} : ${blocked}. Rien n'est rangé dans la banque (mesures sans rapport avec le site).`);
    await p.eval(DISMISS).catch(() => 0);
    await p.eval(SETTLE, 20_000).catch(() => {});
    // Les animations d'entrée (titres découpés, fondus) se terminent avant la capture du héros.
    await sleep(1800);
    await p.eval(DISMISS).catch(() => 0);
    const finalUrl = await p.eval('location.href').catch(() => url);
    shots.push({ file: 'hero.jpg', role: 'héros desktop', viewport: 'desktop' });
    await shoot(p, join(outDir, 'hero.jpg'));

    // Mouvement au chargement : deux images rapprochées montrent ce qui bouge encore.
    await scrollThrough(p);
    const data = await p.eval(EXTRACT, 60_000);
    let secs = (await p.eval(SECTIONS).catch(() => [])) || [];
    // Page longue mais peu de sections détectées (mise en page sans grands blocs) : tranches d'un écran.
    const pageH = Number(data.page?.height) || 0;
    if (secs.length < 3 && pageH > DESKTOP.height * 2.5) {
      const step = Math.max(DESKTOP.height, Math.floor(pageH / sections));
      secs = Array.from({ length: Math.min(sections, Math.floor(pageH / step)) }, (_, i) => ({ top: i * step, height: DESKTOP.height, tag: 'tranche', cls: '', heading: '' }));
    }
    data.url = finalUrl;
    data.sections = [];
    // En-têtes fixes ou collants : déjà visibles sur le héros, ils masqueraient les sections.
    if (secs.length) await p.eval(`for (const el of document.querySelectorAll('body *')) { const s = getComputedStyle(el); if (s.position === 'fixed' || s.position === 'sticky') { el.dataset.gdHidden = el.style.visibility; el.style.visibility = 'hidden'; } }`).catch(() => {});
    for (const [i, s] of secs.slice(0, sections).entries()) {
      // Amène la section à l'écran (déclenche son animation d'entrée), puis capture sa zone (hauteur bornée).
      await p.eval(`window.scrollTo(0, ${Math.max(0, s.top - 40)})`); await sleep(700);
      await p.eval(SETTLE, 10_000).catch(() => {}); await sleep(400);
      const file = `section-${String(i + 1).padStart(2, '0')}.jpg`;
      const height = Math.min(s.height, 1600);
      try {
        await shoot(p, join(outDir, file), { clip: { x: 0, y: s.top, width: DESKTOP.width, height } });
        data.sections.push({ ...s, shot: file });
        shots.push({ file, role: `section ${i + 1}${s.heading ? ` : ${s.heading}` : ''}`, viewport: 'desktop' });
      } catch (e) { log(`⚠ section ${i + 1} : ${e.message}`); }
    }
    if (mobile) {
      try {
        await setViewport(p, MOBILE);
        await goto(p, finalUrl, { waitMs: 2000 });
        const mblocked = await p.eval(BLOCKED).catch(() => '');
        if (mblocked) throw new Error(`version mobile bloquée (${mblocked})`);
        await p.eval(DISMISS).catch(() => 0);
        await p.eval(SETTLE, 15_000).catch(() => {});
        await sleep(1200);
        await p.eval(DISMISS).catch(() => 0);
        await shoot(p, join(outDir, 'mobile.jpg'));
        shots.push({ file: 'mobile.jpg', role: 'héros mobile', viewport: 'mobile' });
        await p.eval(`window.scrollTo(0, innerHeight * 1.2)`); await sleep(900);
        await shoot(p, join(outDir, 'mobile-2.jpg'));
        shots.push({ file: 'mobile-2.jpg', role: 'mobile, plus bas', viewport: 'mobile' });
        data.mobileTypography = (await p.eval(EXTRACT, 60_000))?.typography?.scale?.slice(0, 6) || [];
      } catch (e) { log(`⚠ mobile : ${e.message}`); }
    }
    data.shots = shots;
    data.scrapedAt = new Date().toISOString();
    return data;
  } finally {
    await browser.close();
  }
}

const px = s => `${s.size}px`;
/** Fiche lisible d'un relevé : ce qu'un designer en retient, mesuré. Sert à Claude, au MCP et aux modèles. */
export function describeSnapshot(d = {}) {
  const t = d.typography || {}, c = d.colors || {}, sh = d.shape || {}, m = d.motion || {}, md = d.media || {};
  const lines = [];
  if (t.families?.length) lines.push(`Typo : ${t.families.map(f => `${f.family} (${f.share} % du texte)`).join(', ')}${t.faces?.length ? ` · sources : ${[...new Set(t.faces.map(f => f.host).filter(Boolean))].join(', ') || 'auto-hébergées'}` : ''}`);
  if (t.scale?.length) lines.push(`Échelle : ${t.scale.slice(0, 8).map(s => `${px(s)} ${s.weight}${s.lineHeight !== 'normal' ? `/${s.lineHeight}` : ''}${s.letterSpacing !== '0' ? ` ${s.letterSpacing}` : ''}${s.transform !== 'none' ? ` ${s.transform}` : ''} ${s.family}${s.sample ? ` « ${s.sample.slice(0, 32)} »` : ''}`).join(' · ')}`);
  if (d.mobileTypography?.length) lines.push(`Échelle mobile : ${d.mobileTypography.slice(0, 5).map(s => `${px(s)} ${s.weight} ${s.family}`).join(' · ')}`);
  if (c.backgrounds?.length) {
    const tot = c.backgrounds.reduce((a, b) => a + b.share, 0) || 1;
    lines.push(`Fonds : ${c.backgrounds.map(b => `${b.hex} ${Math.round(b.share / tot * 100)} %`).join(', ')} · textes : ${(c.text || []).map(x => x.hex).join(', ')}${c.accents?.length ? ` · accents : ${c.accents.join(', ')}` : ''}`);
  }
  if (c.gradients?.length) lines.push(`Dégradés : ${c.gradients.slice(0, 2).join(' | ')}`);
  const shape = [sh.radii?.length && `rayons ${sh.radii.join(', ')}`, sh.shadows?.length && `ombres ${sh.shadows.length}`, sh.sectionPadding?.length && `padding de section ${sh.sectionPadding.join(', ')}`, sh.gaps?.length && `gaps ${sh.gaps.join(', ')}`, sh.contentWidth?.length && `largeur de contenu ${sh.contentWidth.join(', ')}`, sh.grids?.length && `grilles ${sh.grids.join(', ')}`].filter(Boolean);
  if (shape.length) lines.push(`Forme : ${shape.join(' · ')}`);
  if (m.libraries?.length) lines.push(`Techniques : ${m.libraries.join(', ')}`);
  if (m.transitions?.length) lines.push(`Transitions : ${m.transitions.slice(0, 5).join(' | ')}`);
  if (m.animations?.length) lines.push(`Animations actives : ${m.animations.slice(0, 5).join(' | ')}`);
  if (m.keyframes?.length) lines.push(`Keyframes : ${m.keyframes.slice(0, 10).join(', ')}`);
  lines.push(`Mouvement réduit respecté : ${m.reducedMotion ? 'oui' : 'non trouvé'}${m.stylesheetsBlocked && !m.stylesheetsBlocked.startsWith('0/') ? ` (feuilles illisibles : ${m.stylesheetsBlocked})` : ''}`);
  if (d.effects?.length) lines.push(`Effets : ${d.effects.map(e => `${e.effect} ×${e.count}${e.examples?.[0] ? ` (${e.examples[0]})` : ''}`).join(' · ')}`);
  lines.push(`Matière : ${md.images || 0} images (${(md.aspect || []).join(', ') || '—'}), ${md.videos || 0} vidéos${md.autoplayVideos ? ` dont ${md.autoplayVideos} en boucle` : ''}, ${md.svgs || 0} SVG, ${md.canvases || 0} canvas`);
  if (d.sections?.length) lines.push(`Sections (${d.sections.length}) : ${d.sections.map(s => `${s.height}px${s.heading ? ` « ${s.heading.slice(0, 40)} »` : ''}`).join(' · ')}`);
  return lines.join('\n');
}

/**
 * Capture des pages locales (propositions HTML) au bon format, viewport émulé par CDP : sur mobile,
 * la fenêtre headless ne descend pas sous ~500 px et la capture était décalée et coupée à droite.
 * @param {{url: string, out: string}[]} pages
 * @param {{width: number, height: number}} viewport
 */
/** Moments capturés pendant l'animation d'entrée (ms après le chargement) : <fichier>.t0150.jpg… */
export const FRAME_TIMES = [150, 600, 1200, 2400];

export async function capturePages(pages, { width = 1440, height = 900 } = {}, { log = () => {}, waitMs = 1200, frames } = {}) {
  if (!pages.length) return [];
  if (frames === true) frames = FRAME_TIMES;
  const browser = await launchBrowser();
  const done = [];
  try {
    const p = await browser.page();
    const mobile = width < 700;
    await setViewport(p, { width, height, mobile, deviceScaleFactor: 1 });
    for (const { url, out } of pages) {
      try {
        await goto(p, url, { waitMs: 300, timeoutMs: 45_000 });
        await p.eval(SETTLE, 20_000).catch(() => {});
        await sleep(waitMs);
        const r = await p.send('Page.captureScreenshot', { format: 'png' }, 30_000);
        writeFileSync(out, Buffer.from(r.data, 'base64'));
        done.push(out);
        // Images dans le temps : une fois polices et images chargées, on fige chaque animation CSS / Web Animations
        // à l'instant voulu (chrono depuis le début de l'entrée), au lieu de courir après le chargement réseau.
        // Des images identiques au même octet près n'apprennent rien : on ne les garde pas.
        for (const ms of FRAME_TIMES.concat(frames || [])) { const old = out.replace(/\.png$/, `.t${String(ms).padStart(4, '0')}.jpg`); if (existsSync(old)) rmSync(old); }
        if (frames?.length) {
          const kept = [];
          let prev = null;
          for (const ms of [...frames].sort((a, b) => a - b)) {
            await p.eval(`(() => { for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = ${Number(ms)}; } catch {} } return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`, 10_000).catch(() => {});
            const f = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }, 30_000);
            if (f.data === prev) continue;
            prev = f.data;
            kept.push({ ms, data: f.data });
          }
          if (kept.length > 1) for (const k of kept) writeFileSync(out.replace(/\.png$/, `.t${String(k.ms).padStart(4, '0')}.jpg`), Buffer.from(k.data, 'base64'));
          else log(`ℹ ${url.split('/').pop()} : aucune animation d'entrée visible (images dans le temps toutes identiques, non gardées)`);
        }
      } catch (e) { log(`⚠ Capture de ${url.split('/').pop()} : ${e.message}`); }
    }
  } finally { await browser.close(); }
  return done;
}
