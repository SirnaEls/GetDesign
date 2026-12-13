// Visual QA : les défauts qui trahissent un rendu IA ou amateur, mesurés sur la page rendue (pas sur le code).
//
//   collision        un texte (ou un filigrane) chevauche un autre texte ou un contrôle       → erreur
//   placeholder-ia   tuile/avatar à initiale ou lettre isolée sur aplat/dégradé               → erreur
//   titre-casse      un nom ou titre court qui casse sur 3 lignes ou plus                      → erreur
//   rayons           trop de rayons différents : éléments venus de templates différents       → erreur
//   point-focal      pas d'élément dominant, ou typographie maximale timide                    → erreur / avertissement
//   cartes-imbriquees une carte (fond + rayon + ombre ou bordure) dans une autre carte          → avertissement
//   grille-4         espacements hors de l'échelle de 4 px                                     → avertissement
//   flottant-sans-voile du texte visible sous un mini-lecteur ou une barre flottante sans voile  → erreur
//   bouton-surdimensionne un rond plein qui écrase une pilule compacte                          → erreur
//   fondu-qui-fuit   un masque de fondu sans bande entièrement transparente avant les contrôles → erreur
//
// inPageVisualQA est passée à la page par toString : aucune référence extérieure.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';

export function inPageVisualQA({ width } = {}) {
  const out = [];
  const vw = Math.min(innerWidth, width || innerWidth), vh = innerHeight;
  const view = { left: 0, top: 0, right: vw, bottom: vh };
  const shown = el => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const area = r => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const inView = r => inter(r, view) > 0.5 * area(r);
  const desc = el => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls.length ? '.' + cls.join('.') : ''}`;
  };
  const alpha = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const effOpacity = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const INTERACTIVE = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=slider]';

  // Boîtes de texte : une par ligne de chaque nœud texte visible.
  const texts = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const v = n.nodeValue.trim();
    if (!v) continue;
    const el = n.parentElement;
    if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName) || !shown(el)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    const op = effOpacity(el) * alpha(s.color);
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2 || !inView(r)) continue;
      // Boîte du glyphe réel (la boîte de ligne déborde de l'interlignage) : resserrée verticalement.
      const pad = Math.max(0, (r.height - size) / 2);
      texts.push({ el, text: v.replace(/\s+/g, ' ').slice(0, 30), size, op, r: { left: r.left, right: r.right, top: r.top + pad, bottom: r.bottom - pad } });
    }
  }
  const decor = t => t.op < 0.6 || t.el.closest('[aria-hidden=true]');
  // Voiles : éléments posés (fixed, sticky, absolute) à fond dégradé ou opaque, même en pointer-events: none
  // (elementsFromPoint ne les voit pas). Un texte sous un voile n'est pas « visible sous » ce qu'il recouvre.
  const veils = [...document.querySelectorAll('body *')].filter(e => {
    const s = getComputedStyle(e);
    if (!['fixed', 'sticky', 'absolute'].includes(s.position) || !shown(e) || e.innerText?.trim()) return false;
    return /gradient/.test(s.backgroundImage) && Number(s.opacity) > 0.5;
  }).map(e => e.getBoundingClientRect());
  const veiled = r => { const x = (r.left + r.right) / 2, y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2; return veils.some(v => x >= v.left && x <= v.right && y >= v.top + (v.bottom - v.top) * 0.25 && y <= v.bottom); };
  // Un texte recouvert par un fond opaque (feuille, lecteur plein écran) ne compte pas : on ne le voit pas.
  const opaqueBg = e => { const s = getComputedStyle(e); return alpha(s.backgroundColor) > 0.85; };
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    const stack = document.elementsFromPoint((t.r.left + t.r.right) / 2, (t.r.top + t.r.bottom) / 2);
    const k = stack.findIndex(e => e === t.el || t.el.contains(e));
    if (k < 0 || stack.slice(0, k).some(e => !e.contains(t.el) && !t.el.contains(e) && opaqueBg(e))) texts.splice(i, 1);
  }

  // 1. Collisions : deux textes d'éléments différents qui se chevauchent, ou un texte sur un contrôle qui ne le contient pas.
  const hits = new Set();
  // Deux éléments se voient-ils l'un sur l'autre au point (x, y) ? Faux si un fond opaque les sépare (feuille, écran par-dessus).
  const opaque = e => { const s = getComputedStyle(e); return alpha(s.backgroundColor) > 0.85 || (s.backgroundImage !== 'none' && !/gradient/.test(s.backgroundImage)); };
  const together = (a, b, x, y) => {
    const stack = document.elementsFromPoint(x, y);
    const ia = stack.findIndex(e => e === a || a.contains(e)), ib = stack.findIndex(e => e === b || b.contains(e));
    if (ia < 0 || ib < 0) return null;
    const [lo, hi] = ia < ib ? [ia, ib] : [ib, ia];
    const upper = stack[lo];
    for (let k = lo + 1; k < hi; k++) { const e = stack[k]; if (e.contains(upper) || e.contains(stack[hi])) continue; if (opaque(e)) return null; }
    return ia < ib ? 'sur' : 'sous';
  };
  const mid = (a, b) => [(Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2, (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2];
  const topmost = (t, o) => !!together(t.el, o.el, ...mid(t.r, o.r));
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const o = inter(a.r, b.r);
    if (o < 0.12 * Math.min(area(a.r), area(b.r))) continue;
    if (!topmost(a, b)) continue;
    if (veiled(a.r) || veiled(b.r)) continue;
    const [big, small] = a.size >= b.size ? [a, b] : [b, a];
    hits.add(`${decor(big) ? 'filigrane ' : ''}« ${big.text} » (${Math.round(big.size)} px, ${desc(big.el)}) chevauche « ${small.text} » (${desc(small.el)})`);
  }
  const controls = [...document.querySelectorAll(INTERACTIVE)].filter(el => shown(el) && !el.closest('[aria-hidden=true]')).map(el => ({ el, r: el.getBoundingClientRect() })).filter(c => inView(c.r));
  for (const t of texts) for (const c of controls) {
    if (c.el.contains(t.el) || t.el.contains(c.el)) continue;
    if (inter(t.r, c.r) < 0.1 * Math.min(area(t.r), area(c.r))) continue;
    const where = together(t.el, c.el, ...mid(t.r, c.r));
    if (!where || veiled(t.r)) continue;
    hits.add(`« ${t.text} » (${Math.round(t.size)} px${decor(t) ? ', décoratif' : ''}) passe ${where} le contrôle ${desc(c.el)}`);
  }
  if (hits.size) out.push({ level: 'erreur', code: 'collision', message: `${hits.size} collision(s) : texte ou filigrane sur un autre texte ou un contrôle (zones de sécurité)`, details: [...hits].slice(0, 8) });

  // Filigranes de texte en pseudo-élément : non mesurables, donc interdits.
  const pseudo = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el)) continue;
    for (const ps of ['::before', '::after']) {
      const s = getComputedStyle(el, ps);
      const c = s.content;
      if (!c || c === 'none' || c === 'normal' || c === '""') continue;
      const txt = c.startsWith('attr(') ? (el.getAttribute(c.slice(5, -1)) || '') : c.replace(/^"|"$/g, '');
      if (txt.trim().length >= 2 && parseFloat(s.fontSize) >= 40) pseudo.push(`${desc(el)}${ps} : « ${txt.slice(0, 20)} » en ${Math.round(parseFloat(s.fontSize))} px`);
    }
  }
  if (pseudo.length) out.push({ level: 'erreur', code: 'collision', message: `${pseudo.length} filigrane(s) de texte en pseudo-élément : position non maîtrisée, zone de sécurité invérifiable`, details: pseudo.slice(0, 5) });

  // 2. Placeholders IA : un bloc à peu près carré ou rond, sur aplat ou dégradé, qui ne contient qu'une initiale ou une lettre.
  const ph = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el) || el.querySelector('img,svg,video,canvas,picture')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 28 || r.width > 420 || !inView(r)) continue;
    const ratio = r.width / r.height;
    if (ratio < 0.75 || ratio > 1.33) continue;
    const txt = (el.innerText || '').trim();
    if (!txt || txt.length > 2 || el.children.length > 1) continue;
    const s = getComputedStyle(el);
    const filled = s.backgroundImage.includes('gradient') || (alpha(s.backgroundColor) > 0.2 && s.backgroundColor !== 'rgba(0, 0, 0, 0)');
    if (!filled || el.parentElement?.closest('*') && ph.some(p => p.el.contains(el))) continue;
    if (/^[0-9]+$/.test(txt)) continue; // un numéro dans une pastille n'est pas un avatar
    ph.push({ el, d: `${desc(el)} « ${txt} » ${Math.round(r.width)}×${Math.round(r.height)} sur ${s.backgroundImage.includes('gradient') ? 'dégradé' : 'aplat'}` });
  }
  if (ph.length) out.push({ level: 'erreur', code: 'placeholder-ia', message: `${ph.length} tuile(s) à initiale ou lettre isolée : le placeholder IA type. Sans vraie image, assume un design typographique ou de matière`, details: ph.slice(0, 6).map(p => p.d) });

  // 3. Titres et noms qui cassent : texte court en graisse ou taille de titre sur 3 lignes et plus.
  const broken = [];
  for (const el of document.querySelectorAll('h1,h2,h3,h4,b,strong,[class*=title],[class*=name],[class*=nom],[class*=titre]')) {
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    const txt = (el.innerText || '').trim().replace(/\s+/g, ' ');
    if (!txt || txt.length > 48) continue;
    const size = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) || size * 1.2;
    const lines = Math.round(el.getBoundingClientRect().height / lh);
    if (lines >= 3 && (size >= 18 || Number(s.fontWeight) >= 500)) broken.push(`« ${txt} » sur ${lines} lignes (${Math.round(el.getBoundingClientRect().width)} px de large, ${Math.round(size)} px)`);
  }
  if (broken.length) out.push({ level: 'erreur', code: 'titre-casse', message: `${broken.length} nom(s) ou titre(s) court(s) cassé(s) sur 3 lignes ou plus : colonne trop étroite ou taille mal choisie`, details: broken.slice(0, 6) });

  // 4. Rayons : un seul langage géométrique.
  const radii = new Map();
  const cards = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const rad = parseFloat(s.borderTopLeftRadius);
    const bg = alpha(s.backgroundColor) > 0.05 || s.backgroundImage !== 'none';
    const edge = s.boxShadow !== 'none' || (parseFloat(s.borderTopWidth) > 0 && alpha(s.borderTopColor) > 0.05);
    if (rad > 0 && (bg || edge) && r.width > 24 && r.height > 24) {
      const pill = rad >= Math.min(r.width, r.height) / 2 - 1;
      const key = pill ? (Math.abs(r.width - r.height) < 2 ? 'cercle' : 'pilule') : `${Math.round(rad)}px`;
      if (!radii.has(key)) radii.set(key, []);
      radii.get(key).push(desc(el));
    }
    if (bg && edge && rad > 0 && r.width > 120 && r.height > 48 && r.width < vw * 0.98) cards.push(el);
  }
  const sized = [...radii.keys()].filter(k => /px$/.test(k));
  if (sized.length > 3) out.push({ level: 'erreur', code: 'rayons', message: `${sized.length} rayons différents (${sized.join(', ')}) : des éléments qui viennent de langages différents. 3 au plus, plus cercle et pilule`, details: sized.map(k => `${k} : ${[...new Set(radii.get(k))].slice(0, 3).join(', ')}`) });
  if (radii.has('pilule') && sized.some(k => parseFloat(k) <= 4)) out.push({ level: 'avertissement', code: 'rayons', message: `Pilules molles (${[...new Set(radii.get('pilule'))].slice(0, 3).join(', ')}) à côté d'angles vifs (${sized.filter(k => parseFloat(k) <= 4).join(', ')}) : un même langage ?` });
  const nested = cards.filter(c => cards.some(o => o !== c && o.contains(c)));
  if (nested.length) out.push({ level: 'avertissement', code: 'cartes-imbriquees', message: `${nested.length} carte(s) dans une carte`, details: nested.slice(0, 4).map(desc) });

  // 5. Point focal : un élément domine-t-il l'écran ?
  const weights = new Map();
  for (const t of texts) if (!decor(t)) weights.set(t.el, Math.max(weights.get(t.el) || 0, t.size));
  const media = [...document.querySelectorAll('img,video,canvas,picture,svg')].filter(el => shown(el)).map(el => el.getBoundingClientRect()).filter(r => inView(r) && area(r) > 0.12 * vw * vh);
  const sizes = [...weights.values()].sort((a, b) => b - a);
  const atTop = (document.scrollingElement || document.documentElement).scrollTop < 40;
  if (sizes.length && !media.length && atTop) {
    const [first, second = 0] = sizes;
    const nextDistinct = sizes.find(s => s < first - 0.5) || 0;
    if (first < 26) out.push({ level: 'erreur', code: 'point-focal', message: `Typographie timide : le plus grand texte de l'écran fait ${Math.round(first)} px, aucun point focal ne s'impose` });
    else if (nextDistinct && first / nextDistinct < 1.35) out.push({ level: 'avertissement', code: 'point-focal', message: `Hiérarchie plate : ${Math.round(first)} px puis ${Math.round(nextDistinct)} px (rapport ${(first / nextDistinct).toFixed(2)}, vise ≥ 1,5)` });
    const atMax = [...weights.entries()].filter(([, s]) => s >= first - 0.5).map(([el]) => el);
    if (atMax.length > 3) out.push({ level: 'avertissement', code: 'point-focal', message: `${atMax.length} éléments à la taille maximale (${Math.round(first)} px) : l'œil ne sait pas où aller`, details: atMax.slice(0, 4).map(el => `${desc(el)} « ${(el.innerText || '').trim().slice(0, 24)} »`) });
  }

  // 6. Grille de 4 px : marges, retraits et gouttières.
  const off = new Map();
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const v = parseFloat(s[p]);
      if (!v || v <= 2 || Math.abs(v - Math.round(v / 4) * 4) < 0.6) continue;
      const k = `${Math.round(v * 10) / 10}px`;
      if (!off.has(k)) off.set(k, new Set());
      off.get(k).add(`${desc(el)} ${p}`);
    }
  }
  if (off.size) out.push({ level: 'avertissement', code: 'grille-4', message: `${off.size} valeur(s) d'espacement hors de l'échelle de 4 px`, details: [...off.entries()].slice(0, 6).map(([k, v]) => `${k} : ${[...v].slice(0, 2).join(', ')}`) });


  // 7. Éléments flottants (mini-lecteur, barre d'onglets) : le contenu qui défile dessous doit être masqué
  //    (fond opaque ou voile dégradé), et un bouton rond plein ne doit pas manger la hauteur d'une pilule compacte.
  const floats = [...document.querySelectorAll('body *')].filter(el => {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') return false;
    if (s.pointerEvents === 'none' && !el.innerText?.trim()) return false; // un voile n'est pas une barre
    if (!shown(el)) return false;
    const r = el.getBoundingClientRect();
    return r.height < vh * 0.3 && r.width > vw * 0.5 && inter(r, view) > 0.5 * area(r) && (r.bottom > vh * 0.8 || r.top < vh * 0.2);
  }).filter((el, _, all) => !all.some(o => o !== el && o.contains(el)));
  const scrim = e => { const s = getComputedStyle(e); return alpha(s.backgroundColor) > 0.85 || /gradient/.test(s.backgroundImage); };
  const se = document.scrollingElement || document.documentElement;
  const saved = se.scrollTop;
  if (se.scrollHeight > vh + 40) { se.style.scrollBehavior = 'auto'; se.scrollTop = Math.min(se.scrollHeight - vh, Math.max(0, (se.scrollHeight - vh) / 2)); }
  const under = new Set(), fat = [];
  for (const f of floats) {
    const fr = f.getBoundingClientRect();
    const bottom = fr.bottom > vh * 0.8;
    const band = bottom ? { left: 0, right: vw, top: fr.top, bottom: vh } : { left: 0, right: vw, top: 0, bottom: fr.bottom };
    const walker2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker2.nextNode(); n; n = walker2.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.nodeValue.trim() || f.contains(el) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || !shown(el)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 2 || inter(r, band) < 0.3 * area(r)) continue;
        const stack = document.elementsFromPoint(Math.min(vw - 1, Math.max(0, (r.left + r.right) / 2)), Math.min(vh - 1, Math.max(0, (r.top + r.bottom) / 2)));
        const k = stack.findIndex(e => e === el || el.contains(e));
        if (k < 0) continue; // déjà caché par plus haut
        if (stack.slice(0, k).some(e => !e.contains(el) && scrim(e)) || veiled(r)) continue;
        under.add(`« ${n.nodeValue.trim().slice(0, 24)} » visible sous ${desc(f)} (pas de voile)`);
        break;
      }
    }
    // Pilule compacte : un rond plein qui touche presque les bords.
    const fs = getComputedStyle(f);
    if (fr.height <= 88 && parseFloat(fs.borderTopLeftRadius) >= 12) {
      for (const b of f.querySelectorAll('button,[role=button],a')) {
        if (!shown(b)) continue;
        const br = b.getBoundingClientRect(), bs = getComputedStyle(b);
        const round = parseFloat(bs.borderTopLeftRadius) >= br.height / 2 - 1 && Math.abs(br.width - br.height) < 4;
        const filled = alpha(bs.backgroundColor) > 0.5 || bs.backgroundImage !== 'none';
        if (!round || !filled) continue;
        const margin = Math.min(br.top - fr.top, fr.bottom - br.bottom);
        if (br.height / fr.height > 0.66 || margin < 10) fat.push(`${desc(b)} : rond plein de ${Math.round(br.height)} px dans ${desc(f)} de ${Math.round(fr.height)} px (marge ${Math.round(margin)} px)`);
      }
    }
  }
  se.scrollTop = saved;
  if (under.size) out.push({ level: 'erreur', code: 'flottant-sans-voile', message: `${under.size} texte(s) visibles sous un élément flottant : ajoute un voile (dégradé vers le fond) derrière la zone et assez de marge basse à la liste`, details: [...under].slice(0, 6) });
  if (fat.length) out.push({ level: 'erreur', code: 'bouton-surdimensionne', message: `${fat.length} bouton(s) rond(s) plein(s) qui écrasent une pilule compacte : un glyphe seul, ou un rond nettement plus petit`, details: fat.slice(0, 4) });

  // 8. Défilement à masque de fondu : la fin du masque doit être entièrement transparente sur une vraie bande,
  //    sinon des diacritiques ou des moitiés de ligne traînent juste au-dessus des contrôles.
  const stopsOf = mask => {
    const m = mask.match(/linear-gradient\((.*)\)\s*$/);
    if (!m) return null;
    const parts = []; let depth = 0, cur = '';
    for (const ch of m[1]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur.trim()); cur = ''; } else cur += ch; }
    parts.push(cur.trim());
    if (/^(to |\d+deg|\d+turn)/.test(parts[0])) { if (!/^(to bottom|180deg|0\.5turn)$/.test(parts[0])) return null; parts.shift(); }
    const stops = parts.map(p => { const col = p.match(/^(rgba?\([^)]*\)|transparent|#[0-9a-f]+|[a-z]+)/i)?.[0] || ''; const pos = p.slice(col.length).match(/(-?[\d.]+)%/); const a = col === 'transparent' ? 0 : alpha(col); return { a, pos: pos ? parseFloat(pos[1]) : null }; });
    stops[0].pos ??= 0; stops[stops.length - 1].pos ??= 100;
    for (let i = 1; i < stops.length - 1; i++) if (stops[i].pos == null) { let j = i; while (stops[j].pos == null) j++; const a = stops[i - 1].pos, b = stops[j].pos; for (let k = i; k < j; k++) stops[k].pos = a + (b - a) * (k - i + 1) / (j - i + 1); }
    return stops;
  };
  const ghosts = [];
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    const mask = s.webkitMaskImage && s.webkitMaskImage !== 'none' ? s.webkitMaskImage : s.maskImage;
    if (!mask || mask === 'none' || !/gradient/.test(mask) || !shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 120) continue;
    const stops = stopsOf(mask);
    if (!stops) continue;
    const lastOpaque = stops.map(x => x.a > 0.02).lastIndexOf(true);
    if (lastOpaque < 0 || lastOpaque === stops.length - 1) continue; // pas de fondu en bas
    const zero = stops.slice(lastOpaque + 1).find(x => x.a <= 0.02);
    const bandPx = zero ? r.height * (100 - zero.pos) / 100 : 0;
    const sizes = [...el.querySelectorAll('*')].filter(shown).map(e => parseFloat(getComputedStyle(e).fontSize)).filter(Boolean);
    const need = Math.max(24, 0.6 * Math.max(16, ...sizes));
    if (bandPx < need) ghosts.push(`${desc(el)} : bande entièrement masquée de ${Math.round(bandPx)} px en bas (il en faut ${Math.round(need)} px pour ses textes de ${Math.round(Math.max(16, ...sizes))} px)`);
  }
  if (ghosts.length) out.push({ level: 'erreur', code: 'fondu-qui-fuit', message: `${ghosts.length} zone(s) défilante(s) à fondu qui laissent passer des fragments de texte près des contrôles du bas`, details: ghosts });

  return out;
}

/* ---------- Boucle de Visual QA : passes de captures, journal, validation ---------- */

export const QA_CODES = ['collision', 'placeholder-ia', 'titre-casse', 'rayons', 'point-focal', 'cartes-imbriquees', 'grille-4', 'flottant-sans-voile', 'bouton-surdimensionne', 'fondu-qui-fuit'];
export const MIN_PASSES = 2;

/** La grille du directeur artistique : ce que Claude doit regarder sur CHAQUE capture, en plus des mesures. */
export const DA_GRID = [
  'Point focal : en 0,5 s, sait-on où regarder ? Le héros de l\'écran est-il monumental, pas un décor ?',
  'Collisions : un texte, un filigrane ou un visuel touche-t-il un bouton, une barre ou une métadonnée ?',
  'Placeholders : avatar à initiale, tuile dégradée, icône dans un rond de couleur, badge fluo ?',
  'Géométrie : un seul langage de rayons, de filets, d\'inputs ; rien ne semble venu d\'un autre template ?',
  'Contenu réel : noms longs, RTL, vide, erreur, actif : une ligne casse-t-elle mal, une colonne est-elle trop étroite ?',
  'Zones molles : vide sans intention, typographie timide, contraste plat, élément qui n\'a pas de raison d\'être ?',
  'Comparaison : posée à côté des références du benchmark, la capture tient-elle ? Sinon, qu\'est-ce qui manque ?',
];

const keyOf = file => basename(file).replace(/\.html?$/i, '');
const qaDir = (design, file) => join(design, 'work', 'qa', keyOf(file));
const hashOf = file => createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 12);

export function readQa(design, file) {
  const p = join(qaDir(design, file), 'journal.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { file: relative(design, resolve(file)), passes: [] };
}

/** Prépare le dossier d'une nouvelle passe (captures du parcours) et renvoie son chemin. */
export function nextPassDir(design, file) {
  const j = readQa(design, file);
  const n = String(j.passes.length + 1).padStart(2, '0');
  const dir = join(qaDir(design, file), `passe-${n}`);
  mkdirSync(dir, { recursive: true });
  return { dir, n: j.passes.length + 1 };
}

/** Enregistre une passe : problèmes mesurés, captures, et ce que le DA a corrigé depuis la passe précédente. */
export function recordPass(design, file, result, { note = '' } = {}) {
  const j = readQa(design, file);
  const prev = j.passes.at(-1);
  const hash = hashOf(file);
  if (prev && !note) throw new Error('Chaque passe après la première dit ce que tu as vu sur les captures et corrigé : --note "…"');
  if (prev && prev.hash === hash) throw new Error('Le fichier n\'a pas changé depuis la passe précédente : regarde les captures, corrige, puis relance.');
  const counts = { bloquant: 0, erreur: 0, avertissement: 0 };
  for (const p of result.problems) counts[p.level] = (counts[p.level] || 0) + 1;
  const visual = result.problems.filter(p => QA_CODES.includes(p.code));
  const pass = {
    n: j.passes.length + 1, at: new Date().toISOString(), hash, note,
    counts, visual: visual.length,
    problems: result.problems.map(p => ({ level: p.level, code: p.code, message: p.message })),
    captures: (result.states || []).filter(s => s.file).map(s => ({ label: s.label, file: s.file })),
  };
  j.passes.push(pass);
  j.validated = null;
  mkdirSync(qaDir(design, file), { recursive: true });
  writeFileSync(join(qaDir(design, file), 'journal.json'), JSON.stringify(j, null, 2));
  return { journal: j, pass };
}

/** La QA est validée : au moins 2 passes (une correction réelle), la dernière sans bloquant ni erreur, sur le fichier actuel. */
export function validateQa(design, file) {
  const j = readQa(design, file);
  const why = [];
  const last = j.passes.at(-1);
  if (j.passes.length < MIN_PASSES) why.push(`${j.passes.length} passe(s) sur ${MIN_PASSES} : un premier rendu n'est jamais publiable, regarde les captures et corrige au moins une fois`);
  if (last && last.hash !== hashOf(file)) why.push('Le fichier a changé depuis la dernière passe : relance getdesign qa pour capturer ce que tu valides');
  if (last && (last.counts.bloquant || last.counts.erreur)) why.push(`La dernière passe a encore ${last.counts.bloquant} bloquant(s) et ${last.counts.erreur} erreur(s)`);
  if (j.passes.slice(1).some(p => !p.note)) why.push('Une passe sans note : dis ce que tu as vu et corrigé');
  if (why.length) return { ok: false, why, journal: j };
  j.validated = { at: new Date().toISOString(), hash: last.hash, passes: j.passes.length };
  writeFileSync(join(qaDir(design, file), 'journal.json'), JSON.stringify(j, null, 2));
  return { ok: true, why: [], journal: j };
}

export function formatQa(j) {
  const lines = [`Visual QA de ${j.file} : ${j.passes.length} passe(s)${j.validated ? ' — validée' : ''}`];
  for (const p of j.passes) lines.push(`  passe ${p.n} : ${p.counts.bloquant} bloquant, ${p.counts.erreur} erreur, ${p.counts.avertissement} avert. (${p.visual} visuel)${p.note ? ` — ${p.note}` : ''}`);
  return lines.join('\n');
}
