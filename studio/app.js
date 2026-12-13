// Studio getdesign : vanilla JS, aucune dépendance. Lit /api/design, se rafraîchit via /events (SSE).
import { dominantColors } from '/lib/palette.js';
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Projet courant : ?p=<id> dans l'URL (chaque onglet garde le sien). Toutes les requêtes le portent,
// les fichiers passent par /p/<id>/… : un onglet ne lit jamais le dossier design/ d'un autre projet.
let PID = new URLSearchParams(location.search).get('p') || '';
let B = '';
const withP = path => PID && path.startsWith('/api/') && !path.startsWith('/api/projects') && !path.startsWith('/api/browse') ? path + (path.includes('?') ? '&' : '?') + 'p=' + encodeURIComponent(PID) : path;
const api = async (path, opts = {}) => {
  const r = await fetch(withP(path), { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || r.statusText), { status: r.status, kind: j.kind, data: j });
  return j;
};

// Navigation rangée selon le vrai déroulé d'un projet : on part du concept, on cherche des références,
// on fait naître des directions et des écrans, puis la direction retenue devient le design system.
// La Banque est à part : elle est commune à tous les projets.
const NAV = [
  { id: 'accueil', items: [['projet', 'Accueil']] },
  { id: 'concept', step: 1, title: 'Besoins & concept', items: [['ux', 'Besoins & parcours'], ['vision', 'Vision & concept']] },
  { id: 'refs', step: 2, title: 'Références', items: [['moodboard', 'Moodboard'], ['importer', 'Ajouter des liens']] },
  { id: 'ecrans', step: 3, title: 'Écrans', items: [['versions', 'Propositions'], ['gout', 'Ton goût'], ['banc', 'Banc d\'essai']] },
  { id: 'ds', step: 4, title: 'Design system', items: [['couleurs', 'Couleurs'], ['typo', 'Typographie'], ['composants', 'Composants'], ['marque', 'Marque'], ['regles', 'Règles']] },
  { id: 'commun', shared: true, title: 'Banque de références', items: [['banque', 'Banque de références']] },
];
const ROUTES = NAV.flatMap(g => g.items);
const groupOf = r => NAV.find(g => g.items.some(([k]) => k === r));
const LABEL = { claude: 'Claude', gpt: 'GPT', gemini: 'Gemini', fusion: 'Fusion' };
const CIRCLE = { 'hors-categorie': 'hors catégorie', produit: 'produit', domaine: 'domaine', categorie: 'catégorie' };
const TYPE_FR = { component: 'composant', layout: 'mise en page', motion: 'mouvement', interaction: 'interaction', typo: 'typo', palette: 'palette', texture: 'matière', imagery: 'image', navigation: 'navigation', principle: 'principe' };
/** Nom d'une proposition : "gemini-2" → "Gemini · direction 2" (libellés de meta.json sinon). */
const labelOf = (k, v) => v?.labels?.[k] || LABEL[k] || String(k).replace(/^(claude|gpt|gemini)-(\d+)$/, (_, p, n) => `${LABEL[p]} · direction ${n}`).replace(/^fusion-(\d+)$/, 'Fusion $1');
const usd = x => x == null ? '?' : x > 0 && x < 0.01 ? '< 0,01 $' : `${Number(x).toFixed(2).replace('.', ',')} $`;
const price = m => `${String(m.in).replace('.', ',')} / ${String(m.out).replace('.', ',')} $`;
const state = {
  data: null, theme: '', stamp: Date.now(), version: null, focus: null, viewport: 'desktop',
  log: [], running: false, pending: false, imports: [], colorTried: new Set(),
};

const CLOSED = /(^|\.)(pinterest\.[a-z.]+|pin\.it|instagram\.com|x\.com|twitter\.com|threads\.(net|com))$/;
const isClosed = u => CLOSED.test(host(u));
const swatches = (colors, big) => colors?.length ? `<div class="pal${big ? ' big' : ''}">${colors.map(c => `<span class="cs${c.accent ? ' accent' : ''}" style="background:${esc(c.hex)};flex:${Math.max(Number(c.share) || 0, 6)}" title="${esc(c.hex)}${c.accent ? ' · accent' : ` · ${c.share} %`}" data-hex="${esc(c.hex)}"></span>`).join('')}</div>` : '';

/* ---------- Markdown minimal ---------- */
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
function md(src = '') {
  const lines = src.replace(/<!--[\s\S]*?-->/g, '').split('\n');
  let html = '', list = null, para = [], code = null, quote = [];
  const flushP = () => { if (para.length) { html += `<p>${inline(para.join(' '))}</p>`; para = []; } };
  const flushL = () => { if (list) { html += `<${list.t}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.t}>`; list = null; } };
  const flushQ = () => { if (quote.length) { html += `<blockquote>${md(quote.join('\n'))}</blockquote>`; quote = []; } };
  for (const line of lines) {
    if (code !== null) { if (/^```/.test(line)) { html += `<pre><code>${esc(code)}</code></pre>`; code = null; } else code += line + '\n'; continue; }
    if (/^```/.test(line)) { flushP(); flushL(); flushQ(); code = ''; continue; }
    const q = line.match(/^>\s?(.*)/); if (q) { flushP(); flushL(); quote.push(q[1]); continue; } else flushQ();
    const h = line.match(/^(#{1,4})\s+(.*)/); if (h) { flushP(); flushL(); html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`; continue; }
    const li = line.match(/^\s*([-*]|\d+\.)\s+(.*)/);
    if (li) { flushP(); const t = /\d/.test(li[1]) ? 'ol' : 'ul'; if (!list || list.t !== t) { flushL(); list = { t, items: [] }; } list.items.push(li[2]); continue; }
    if (!line.trim()) { flushP(); flushL(); continue; }
    if (list && /^\s{2,}/.test(line)) { list.items[list.items.length - 1] += ' ' + line.trim(); continue; }
    para.push(line.trim());
  }
  flushP(); flushL(); flushQ();
  return html;
}
const isBlank = s => !s.replace(/<!--[\s\S]*?-->/g, '').split('\n').some(l => l.trim() && !/^#|^>|^_.*_$|^-\s*[^:]*:\s*$|^\d+\.\s*_/.test(l.trim()) && !/^-\s*$/.test(l.trim()));

/* ---------- Couleurs ---------- */
const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
function rgbOf(color) {
  ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data; return { r, g, b, a };
}
const hexOf = c => { const { r, g, b } = rgbOf(c); return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); };
function lum({ r, g, b }) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); }
function contrast(a, b) { const [x, y] = [lum(rgbOf(a)), lum(rgbOf(b))].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); }
function ratioTag(a, b, min = 4.5) { const r = contrast(a, b); return `<span class="ratio ${r >= min ? 'ok' : 'bad'}" title="Contraste WCAG (min ${min})">${r.toFixed(1)}</span>`; }

const probe = document.createElement('div'); probe.style.display = 'none'; document.body.append(probe);
function cssVar(name) { probe.dataset.theme = state.theme; if (!state.theme) delete probe.dataset.theme; return getComputedStyle(probe).getPropertyValue(name).trim(); }
const kebab = s => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_.]+/g, '-').toLowerCase();
function groupEntries(tree, path = []) {
  const out = [];
  for (const [k, v] of Object.entries(tree || {})) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && '$value' in v) out.push({ key: [...path, k].join('.'), name: [...path, k].join('-'), value: v.$value, desc: v.$description || '' });
    else if (v && typeof v === 'object') out.push(...groupEntries(v, [...path, k]));
    else out.push({ key: [...path, k].join('.'), name: [...path, k].join('-'), value: v, desc: '' });
  }
  return out;
}

/* ---------- Pages ---------- */
const kicker = () => { const g = groupOf(route()); return g?.step ? `<div class="kicker">Étape ${g.step} · ${esc(g.title)}</div>` : g?.shared ? `<div class="kicker">${esc(g.title)}</div>` : ''; };
const subtabs = () => { const g = groupOf(route()); return g && g.items.length > 1 ? `<nav class="subtabs" aria-label="${esc(g.title)}">${g.items.map(([k, l]) => `<a href="#${k}" class="${k === route() ? 'on' : ''}">${esc(l)}</a>`).join('')}</nav>` : ''; };
const head = (title, sub, right = '') => subtabs() + `<div class="page-head"><div>${kicker()}<h1 class="page">${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>${right}</div>`;

// Bandeau : d'où viennent les couleurs, la typo et les composants affichés.
const directionBanner = d => {
  const p = d.project || {};
  if (p.tokensDefault) return `<div class="panel banner warn"><b>Valeurs par défaut de getdesign, pas celles de ton app.</b> Dans Propositions (étape 3), adopte-en une puis « En faire la direction du projet » : sa palette, sa typo et ses polices remplaceront celles-ci.</div>`;
  if (p.direction) return `<div class="panel banner"><span>Direction du projet : <b>${esc(p.direction.nom || p.direction.file)}</b>${p.direction.familleNom ? ` · ${esc(p.direction.familleNom)}` : ''} · écran ${esc(p.direction.screen)} (${esc(p.direction.version)})</span><button class="btn sm ghost" data-revert>Annuler cette direction</button></div>`;
  return '';
};

// Réglages Gemini de la comparaison : nombre de directions, modèle économique, modèle puissant et son usage.
// Enregistrés dans design.config.json dès qu'ils changent ; le coût estimé suit.
function modelsRow(d) {
  const cat = d.catalogue || [];
  const opt = (sel) => {
    const list = cat.some(m => m.id === sel) ? cat : [...cat, { id: sel, label: sel, tier: 'personnalisé' }];
    return list.map(m => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(m.label)} · ${esc(m.tier)}${m.in !== undefined ? ` · ${price(m)}/M` : ''}</option>`).join('');
  };
  if ((d.active || []).length > 1 || !(d.active || ['gemini']).includes('gemini')) return '';
  return `<div class="cmp-row models-row" style="margin:8px 0;gap:12px;flex-wrap:wrap;align-items:flex-end">
    <label class="field" style="margin:0"><span class="label">Directions</span><select class="f" name="directions" data-model-cfg>${[2, 3, 4].map(n => `<option ${n === d.directions ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="field" style="margin:0;flex:1;min-width:220px"><span class="label">Modèle (lectures, critique${d.pro === 'off' ? ', rendus' : ''})</span><select class="f" name="gemini" data-model-cfg>${opt(d.models?.gemini)}</select></label>
    <label class="field" style="margin:0"><span class="label">Modèle puissant</span><select class="f" name="pro" data-model-cfg>
      <option value="off" ${d.pro === 'off' ? 'selected' : ''}>Non</option><option value="render" ${d.pro === 'render' ? 'selected' : ''}>Pour les rendus</option><option value="all" ${d.pro === 'all' ? 'selected' : ''}>Partout</option></select></label>
    ${d.pro !== 'off' ? `<label class="field" style="margin:0;flex:1;min-width:220px"><span class="label">Lequel</span><select class="f" name="geminiPro" data-model-cfg>${opt(d.models?.geminiPro)}</select></label>` : ''}
  </div>`;
}

let estimateTimer = null;
/** Coût estimé de la comparaison telle que réglée (aucun appel modèle). */
function refreshEstimate(delay = 300) {
  clearTimeout(estimateTimer);
  estimateTimer = setTimeout(async () => {
    const f = $('#cmp-form'); if (!f) return;
    const fd = new FormData(f);
    try {
      state.estimate = await api('/api/estimate', { method: 'POST', body: { task: fd.get('task') || '', only: fd.getAll('m'), judge: !!fd.get('judge'), images: !!fd.get('images'), diverge: !!fd.get('diverge') } });
      const el = $('#cost-est');
      if (el) el.textContent = `Coût estimé : ${state.estimate.text} · ${state.estimate.calls.min}${state.estimate.calls.max > state.estimate.calls.min ? `–${state.estimate.calls.max}` : ''} appels`;
    } catch {}
  }, delay);
}

// Résumé de la décision d'une comparaison : choix final, gardées et rejetées avec leurs raisons.
/** Itérations : la lignée v1 → v2 → v3… et le champ « Ton retour ». */
/** Lignées d'itérations d'une version : racine → [v2, v3…], dernière passe de chaque racine. */
function lineages(cur) {
  const its = cur.iterations || [], key = f => String(f || '').replace(/\.html$/, '');
  const chains = {}, rootOf = {}, latest = {}, isIter = new Set();
  for (const i of its) {
    const k = key(i.file);
    const r = i.root || rootOf[key(i.from)] || key(i.from);
    (chains[r] ||= []).push(i); rootOf[k] = r; isIter.add(k);
  }
  for (const [r, list] of Object.entries(chains)) { rootOf[r] = r; latest[r] = key(list.at(-1).file); }
  return { chains, rootOf, latest, isIter };
}
/** Ce qu'une passe a changé, en une ligne. */
const oneLine = it => {
  const src = String(it.changes || it.feedback || '').replace(/[#*`>_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const first = src.split(/(?<=[.!?])\s/)[0] || src;
  return first.length > 120 ? first.slice(0, 117) + '…' : first;
};
/** Bloc « Version actuelle · historique » d'une carte qui fait partie d'une lignée. */
function lineageBlock(cur, k, lin) {
  const root = lin.rootOf[k]; if (!root || !lin.chains[root]) return '';
  const chain = lin.chains[root], last = lin.latest[root], isLast = k === last;
  const n = it => it.n || Number(String(it.file).match(/v(\d+)/)?.[1]) || '?';
  const score = kk => { const c = cur.critic?.[kk]; return c ? ` <span class="m">· banalité ${c.banal}/10${c.premium !== undefined ? `, premium ${c.premium}/10` : ''}</span>` : ''; };
  const row = (kk, label, text) => `<li class="${kk === k ? 'on' : ''}${kk === last ? ' last' : ''}"><button class="lin-v" data-focus-to="${esc(kk)}">${esc(label)}</button><span>${esc(text)}${kk === last ? ' <b class="lin-cur">actuelle</b>' : ''}${score(kk)}</span></li>`;
  const rows = [row(root, 'v1', `Direction d'origine${cur.readings?.[root]?.nom ? ` « ${cur.readings[root].nom} »` : ''}`), ...chain.map(it => row(it.file.replace(/\.html$/, ''), `v${n(it)}`, oneLine(it)))];
  const lastN = n(chain.at(-1));
  return `<div class="lineage ${isLast ? '' : 'old'}">
    ${isLast ? `<div class="lin-h"><b>Version actuelle : v${lastN}</b> <span class="m">C'est celle à juger : v1 à v${lastN - 1} sont les passes précédentes de la même direction, chacune corrige la d'avant.</span></div>`
      : `<div class="lin-h"><b>Tu regardes une ancienne passe.</b> <button class="btn sm" data-focus-to="${esc(last)}">Revenir à v${lastN} (actuelle)</button></div>`}
    <details ${isLast ? '' : 'open'}><summary class="m">Historique des ${chain.length + 1} passes</summary><ol class="lin-list">${rows.reverse().join('')}</ol></details></div>`;
}

/** Propositions d'une version : toutes les clés, les lignées, et celles à montrer (dernière passe de chaque direction). */
function propsOf(v) {
  const order = [...(v.order || []), 'claude', 'gpt', 'gemini', 'fusion'];
  const keys = [...new Set([...order.filter(k => v.status?.[k] || v.files.includes(k + '.html')), ...Object.keys(v.status || {}).filter(k => k !== 'critique'), ...v.files.map(f => f.replace(/\.html$/, ''))])];
  const lin = lineages(v);
  const grid = [...new Set(keys.filter(k => !lin.isIter.has(k)).map(k => lin.latest[k] || k))];
  const fbOf = k => v.feedback?.[k + '.html'] || {};
  return { keys, lin, grid, fbOf };
}

/** Galerie : toutes les propositions côte à côte, rendues au format choisi (desktop ou mobile). */
function gallery(d, vs) {
  const groups = (d.byScreen || []).filter(g => g.versions.length);
  const screenOfV = id => groups.find(g => g.versions.some(x => x.id === id));
  const filter = groups.some(g => g.screen === state.screenFilter) ? state.screenFilter : '';
  const order = g => groups.indexOf(g);
  const tiles = [];
  for (const v of vs) {
    const g = screenOfV(v.id);
    if (filter && g?.screen !== filter) continue;
    const { grid, fbOf, lin } = propsOf(v);
    for (const k of grid) {
      if (state.hideRejected && fbOf(k).verdict === 'reject') continue;
      tiles.push({ v, k, g, fb: fbOf(k), lin });
    }
  }
  tiles.sort((a, b) => (order(a.g) - order(b.g)) || String(b.v.createdAt).localeCompare(String(a.v.createdAt)));
  const countOf = g => vs.filter(v => screenOfV(v.id) === g).reduce((n, v) => n + propsOf(v).grid.length, 0);
  const total = groups.reduce((n, g) => n + countOf(g), 0);
  const chips = `<div class="gfilter" role="tablist" aria-label="Écrans">
    <button role="tab" class="${filter ? '' : 'on'}" aria-selected="${!filter}" data-screen-filter="">Tous <span>${total}</span></button>
    ${groups.map(g => `<button role="tab" class="${g.screen === filter ? 'on' : ''}" aria-selected="${g.screen === filter}" data-screen-filter="${esc(g.screen)}">${g.final ? '<i class="ok" title="Choix final fait">✓</i>' : ''}${esc(g.screen)} <span>${countOf(g)}</span></button>`).join('')}</div>`;
  const tile = ({ v, k, g, fb, lin }) => {
    const file = k + '.html', st = v.status?.[k] || (v.files.includes(file) ? 'done' : '');
    const multi = propsOf(v).grid.length > 1;
    const title = (v.label || v.task || v.id) + (multi ? ` · ${labelOf(lin.rootOf[k] || k, v)}` : '');
    const it = lin.rootOf[k] && lin.rootOf[k] !== k ? (v.iterations || []).find(i => i.file === file) : null;
    const thumb = st === 'done' || v.files.includes(file)
      ? `<div class="viewport" data-vp="${state.viewport}"><iframe src="${B}/design/versions/${esc(v.id)}/${esc(file)}?v=${state.stamp}" title="${esc(title)}" loading="lazy" tabindex="-1"></iframe></div>`
      : `<div class="gthumb-st ${st === 'error' || st === 'interrupted' ? 'err' : ''}">${st === 'error' ? 'Erreur' : st === 'interrupted' ? 'Interrompue' : 'Génération…'}</div>`;
    const adopted = v.adopted === file;
    const badge = adopted ? '<span class="gbadge ok">✓ Choisie</span>' : fb.verdict === 'keep' ? '<span class="gbadge keep">Gardée</span>' : fb.verdict === 'reject' ? '<span class="gbadge rej">Rejetée</span>' : '';
    return `<article class="gtile ${adopted ? 'adopted' : ''} ${fb.verdict === 'reject' ? 'rejected' : ''}" data-ver="${esc(v.id)}" data-file="${esc(file)}">
      <button class="gthumb" data-open-tile="${esc(k)}" aria-label="Agrandir ${esc(title)}">${thumb}${badge}</button>
      <div class="gmeta"><div class="gtitle" title="${esc(title)}">${esc(title)}</div>
        <div class="gsub">${esc(g?.screen || '')}${it?.n ? ` · v${it.n}` : ''} · ${esc(fmtDate(v.createdAt))}</div></div>
      <div class="gact">
        ${adopted ? '<span class="gact-done" title="Choix final de cet écran">✓ Choisie</span>' : '<button class="gbtn primary" data-adopt title="Choix final pour cet écran">Choisir</button>'}
        <button class="gbtn ${fb.verdict === 'keep' ? 'on' : ''}" data-verdict="keep" title="À garder pour la fusion" aria-pressed="${fb.verdict === 'keep'}">Garder</button>
        <button class="gbtn ${fb.verdict === 'reject' ? 'on' : ''}" data-verdict="reject" title="Rien à reprendre" aria-pressed="${fb.verdict === 'reject'}">Rejeter</button>
        <a class="gbtn icon" href="${B}/design/versions/${esc(v.id)}/${esc(file)}" target="_blank" data-open-vp title="Ouvrir dans un onglet" aria-label="Ouvrir dans un onglet">↗</a></div>
    </article>`;
  };
  return chips +
    `<div class="gtools"><span class="m">${tiles.length} proposition${tiles.length > 1 ? 's' : ''} · clique un aperçu pour l'agrandir, donner ton retour et itérer</span><label class="chk"><input type="checkbox" data-hide-rejected ${state.hideRejected ? 'checked' : ''}> Masquer les rejetées</label></div>` +
    (tiles.length ? `<div class="ggrid" data-vp="${state.viewport}">${tiles.map(tile).join('')}</div>` : '<div class="empty">Rien à montrer avec ce filtre.</div>');
}

function iterations(d, cur, keys, fbOf) {
  const its = cur.iterations || [];
  const kept = keys.filter(k => fbOf(k).verdict === 'keep');
  const base = its.length ? its.at(-1).file : cur.adopted || (kept[0] ? kept[0] + '.html' : '');
  if (!base) return '';
  const next = Math.max(1, ...its.map(i => i.n || 1)) + 1;
  return `<div class="panel iter">
    <div class="iter-h"><span class="label">Améliorer</span><span class="m">${its.length ? `Ton retour part de <b>v${its.at(-1).n}</b>, la version actuelle, et donne v${next}. L'historique des passes est sur la carte.` : 'On affine la direction choisie : chaque retour donne une version de plus, qui garde tout le reste.'}</span></div>
    <form id="iter-form" class="iter-form"><input type="hidden" name="from" value="${esc(base)}">
      <textarea class="f" name="feedback" rows="2" placeholder="Ton retour sur ${esc(its.length ? `v${its.at(-1).n}` : 'v1')} : ce qui doit changer, précisément (ex : le nom de la sourate deux fois plus grand, moins de gris, le lecteur toujours visible)"></textarea>
      <div class="iter-f"><span class="m">Ou dans Claude Code : <code>/design-iterate</code> (sans coût d'API)</span><button class="btn primary" ${state.running ? 'disabled' : ''}>Itérer → v${next}</button></div></form>
  </div>`;
}

function decision(d, cur, keys, fbOf) {
  const name = k => esc(labelOf(k, cur));
  const reason = k => fbOf(k).reason || fbOf(k).comment || '';
  const adoptedKey = cur.adopted?.replace(/\.html$/, '');
  const dir = d.project?.direction;
  const isDirection = dir && dir.version === cur.id && dir.file === cur.adopted;
  const line = (verdict, label) => { const ks = keys.filter(k => fbOf(k).verdict === verdict && k !== adoptedKey); return ks.length ? `<div><span class="label">${label}</span> ${ks.map(k => `<b>${name(k)}</b>${reason(k) ? ` : ${esc(reason(k))}` : ''}`).join(' · ')}</div>` : ''; };
  return `<div class="panel decision">
    <div>${adoptedKey ? `<span class="label">Choix final</span> <b>${name(adoptedKey)}</b>${reason(adoptedKey) ? ` : ${esc(reason(adoptedKey))}` : ''}` : '<span class="label">Choix final</span> <span class="m">pas encore : « Choisir » sur la proposition retenue</span>'}</div>
    ${line('keep', 'Gardées')}${line('reject', 'Rejetées')}
    ${adoptedKey ? (isDirection ? '<div class="m">✓ C\'est la direction du projet (couleurs, typo, composants).</div>' : `<div><button class="btn sm" data-direction="${esc(cur.adopted)}">En faire la direction du projet</button> <span class="m">sa palette, sa typo et ses polices remplacent les tokens actuels (annulable)</span></div>`) : ''}
  </div>`;
}

const STATUS = { 'choisi': ['ok', 'Choisi'], 'en cours': ['wip', 'En cours'], 'couvert': ['wip', 'Dans le prototype'], 'à explorer': ['todo', 'À explorer'] };

/* ---------- Avancement du projet ---------- */
/** État de chaque étape du parcours (done / wip / todo), calculé depuis ce que contient design/. */
function steps(d) {
  const p = d.project || {}, sc = p.screens || [];
  const filled = k => d.docs?.[k] && !isBlank(d.docs[k].content);
  const refs = (d.moodboard?.refs || []).filter(r => r.verdict !== 'avoid').length;
  const chosen = sc.filter(s => s.status === 'choisi').length;
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
  return {
    concept: filled('concept') && d.ux?.ok ? { state: 'done', label: `Besoins joués (${plural(d.ux.flux.length, 'flux')}), concept posé` } : filled('concept') ? { state: 'wip', label: 'Concept posé, besoins et flux UX à écrire' } : d.ux?.ok ? { state: 'wip', label: 'Besoins posés, concept à écrire' } : filled('brief') || filled('vision') ? { state: 'wip', label: 'Brief commencé, besoins à écrire' } : { state: 'todo', label: 'Rien d\'écrit' },
    refs: d.audit?.ok ? { state: 'done', label: `${plural(refs, 'référence')}, recherche suffisante` } : refs ? { state: 'wip', label: `${plural(refs, 'référence')}, encore trop mince` } : { state: 'todo', label: 'Moodboard vide' },
    ecrans: sc.length && chosen === sc.length ? { state: 'done', label: `${chosen}/${sc.length} écrans choisis` } : d.versions?.length ? { state: 'wip', label: `${chosen}/${sc.length || 0} écrans choisis · ${plural(d.versions.length, 'proposition')}` } : { state: 'todo', label: 'Aucune proposition' },
    ds: !p.tokensDefault && (p.components || []).length ? { state: 'done', label: `Direction « ${p.direction?.nom || 'à la main'} » · ${plural(p.components.length, 'composant')}` } : !p.tokensDefault ? { state: 'wip', label: 'Direction choisie, composants à extraire' } : { state: 'todo', label: 'Valeurs par défaut' },
  };
}

/** La seule chose à faire maintenant, avec la commande à lancer dans Claude Code et la page où regarder. */
function nextAction(d) {
  const p = d.project || {}, st = steps(d), sc = p.screens || [];
  if (st.concept.state !== 'done' && (filled(d, 'brief') || filled(d, 'vision')) && !d.ux?.ok) return { step: 1, title: 'Poser les besoins avant de dessiner', why: 'Pour qui, pour faire quoi, dans quelle situation, en combien de gestes : le design sera joué contre ces flux.', cmd: '/design-ux', href: 'ux', cta: 'Ouvrir Besoins & parcours' };
  if (st.concept.state !== 'done') return { step: 1, title: 'Poser le concept', why: 'L\'IA doit comprendre le produit, l\'idée et le moment signature avant de dessiner quoi que ce soit.', cmd: st.concept.state === 'todo' ? '/design-brief' : '/design-concept', href: 'vision', cta: 'Ouvrir Vision & concept' };
  if (st.refs.state !== 'done') return { step: 2, title: 'Trouver des références de haut niveau', why: 'Claude cherche seul, scrape et garde le meilleur dans le moodboard et la Banque. Sans ça, les propositions restent génériques.', cmd: '/design-research', href: 'moodboard', cta: 'Ouvrir le moodboard' };
  if (!d.versions?.length) return { step: 3, title: 'Faire naître une première direction', why: 'Claude Code rend une direction complète à partir du concept et des références, puis la passe en finition.', cmd: '/design-craft', href: 'versions', cta: 'Ouvrir les propositions' };
  if (p.tokensDefault) return { step: 3, title: 'Choisir la direction du projet', why: 'Dans Propositions, garde la meilleure puis « En faire la direction du projet » : ses couleurs et sa typo deviennent le design system.', href: 'versions', cta: 'Ouvrir les propositions' };
  const todo = sc.find(s => s.status === 'à explorer'), open = sc.find(s => s.status === 'en cours');
  if (open) return { step: 3, title: `Finir l'écran « ${open.screen} »`, why: 'Donne ton retour sur les propositions, itère (v2, v3…) puis choisis la version finale.', cmd: '/design-iterate', href: 'versions', cta: 'Ouvrir les propositions', screen: open.screen };
  if (todo) return { step: 3, title: `Explorer l'écran « ${todo.screen} »`, why: 'Cet écran du parcours n\'a encore aucune proposition.', cmd: `/design-craft ${todo.screen}`, href: 'versions', cta: 'Ouvrir les propositions', screen: todo.screen };
  if (!(p.components || []).length) return { step: 4, title: 'Extraire les composants', why: 'Les boutons, cartes et champs de la direction retenue, prêts à réutiliser dans l\'app.', cmd: 'getdesign components', href: 'composants', cta: 'Ouvrir les composants' };
  return { step: 4, title: 'Appliquer le design à l\'app', why: 'Le design system est prêt : Claude l\'applique écran par écran, puis le relit.', cmd: '/design-apply', href: 'composants', cta: 'Voir le design system' };
}

const STATE_FR = { done: 'Fait', wip: 'En cours', todo: 'À faire' };
function homeTop(d) {
  const st = steps(d), n = nextAction(d);
  const stepCards = NAV.filter(g => g.step).map(g => {
    const s = st[g.id], cur = g.step === n.step;
    return `<a class="panel hstep ${s.state}${cur ? ' cur' : ''}" href="#${g.items[0][0]}">
      <div class="hstep-h"><span class="nav-n ${s.state}">${s.state === 'done' ? '✓' : g.step}</span><span class="pill ${s.state === 'done' ? 'ok' : s.state === 'wip' ? 'wip' : 'todo'}">${cur ? 'Maintenant' : STATE_FR[s.state]}</span></div>
      <b>${esc(g.title)}</b><div class="m">${esc(s.label)}</div>
      <div class="hstep-p">${g.items.map(([, l]) => esc(l)).join(' · ')}</div></a>`;
  }).join('');
  return `<div class="hsteps">${stepCards}</div>
    <section class="panel hnext"><div class="hnext-b"><span class="label">Prochaine action · étape ${n.step}</span><h2>${esc(n.title)}</h2><p>${esc(n.why)}</p></div>
      <div class="hnext-a">${n.cmd ? `<button class="cmdchip" data-copy="${esc(n.cmd)}" title="Copier, puis colle dans Claude Code"><code>${esc(n.cmd)}</code><span>Copier</span></button>` : ''}
      <a class="btn primary" href="#${n.href}"${n.screen ? ` data-goto-screen="${esc(n.screen)}"` : ''}>${esc(n.cta)} →</a></div></section>`;
}

const filled = (d, k) => d.docs?.[k] && !isBlank(d.docs[k].content);

const pages = {
  ux(d) {
    const u = d.ux || { jobs: [], contextes: [], ecrans: [], flux: [], problems: [], tips: [] };
    const run = id => (u.dernier?.runs || []).find(r => r.id === id);
    const rl = c => { const g = u.rules?.[c.id] || {}; return [`cibles ≥ ${g.cibleMin} px`, g.texteMin && `texte ≥ ${g.texteMin} px`, g.actionsMax && `${g.actionsMax} actions max`, g.saisie === false && 'aucune saisie', g.pouce && 'à portée du pouce', g.theme && `thème ${g.theme}`].filter(Boolean).join(' · '); };
    const ctxName = id => u.contextes.find(c => c.id === id)?.nom || id;
    const status = u.ok ? '<span class="pill ok">Prêt à dessiner</span>' : `<span class="pill todo">${u.problems.length} manque(s)</span>`;
    const doc = d.docs?.ux;
    return head('Besoins & parcours', 'On ne dessine pas pour dessiner : pour qui, pour faire quoi, dans quelle situation, en combien de gestes. Rempli par <code>/design-ux</code> ; chaque flux est joué sur le rendu par <code>getdesign ux jouer</code>.', status) +
      (u.problems.length ? `<section class="panel" style="padding:14px 18px"><b>Avant de dessiner</b><ul>${u.problems.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${u.tips.length ? `<div class="m">${u.tips.map(esc).join('<br>')}</div>` : ''}</section>` : u.tips.length ? `<section class="panel" style="padding:14px 18px"><div class="m">${u.tips.map(esc).join('<br>')}</div></section>` : '') +
      `<h2 class="sec">Jobs <small>ce que les personnes veulent accomplir</small></h2><div class="docs">${u.jobs.map(j => `<article class="panel doc"><div class="doc-meta"><span class="label">${j.priorite === 1 ? 'Prioritaire' : 'Job'}${j.qui ? ` · ${esc(j.qui)}` : ''}</span></div><p>Quand <b>${esc(j.quand)}</b>, je veux <b>${esc(j.veux)}</b>, pour ${esc(j.pour)}.</p></article>`).join('') || '<p class="m">Aucun job.</p>'}</div>` +
      `<h2 class="sec">Contextes d'usage <small>ce qui est occupé, et les seuils qui en découlent</small></h2><div class="docs">${u.contextes.map(c => `<article class="panel doc"><div class="doc-meta"><span class="label">${esc(c.nom)}</span></div><p>${[c.mains && `Mains ${esc(c.mains)}`, c.yeux && `yeux ${esc(c.yeux)}`, c.attention && `attention ${esc(c.attention)}`, c.environnement && esc(c.environnement)].filter(Boolean).join(' · ')}</p><div class="m">${esc(rl(c))}</div></article>`).join('') || '<p class="m">Aucun contexte : les seuils restent ceux d\'un bureau.</p>'}</div>` +
      (u.ecrans.length ? `<h2 class="sec">Hiérarchie des écrans</h2><div class="docs">${u.ecrans.map(e => `<article class="panel doc"><div class="doc-meta"><span class="label">${esc(e.nom)}</span></div><p><b>En 1 s :</b> ${esc(e.voir)}</p><p><b>Action principale :</b> ${esc(e.action)}</p></article>`).join('')}</div>` : '') +
      `<h2 class="sec">Flux testés ${u.dernier ? `<small>joués sur ${esc(u.dernier.file)}</small>` : ''}</h2><div class="docs">${u.flux.map(f => { const r = run(f.id); return `<article class="panel doc"><div class="doc-meta"><span class="label">${esc(f.nom)}${f.contexte ? ` · ${esc(ctxName(f.contexte))}` : ''}</span>${r ? `<span class="pill ${r.ok ? 'ok' : 'ko'}">${r.ok ? '✓' : '✖ en échec ·'} ${r.gestes}/${f.budget} geste${f.budget > 1 ? 's' : ''}</span>` : `<span class="pill wip">pas encore joué · budget ${f.budget}</span>`}</div><p>${esc(f.critere)}</p><div class="m">${(f.etapes || []).map(e => esc(`${e.ecran ? `${e.ecran} › ` : ''}${e.cible}`)).join(' → ')} ⇒ ${esc(f.succes)}</div></article>`; }).join('') || '<p class="m">Aucun flux.</p>'}</div>` +
      (doc && !isBlank(doc.content) ? `<h2 class="sec">Le raisonnement <small>design/ux.md</small></h2><article class="panel doc md">${md(doc.content)}</article>` : '');
  },
  projet(d) {
    const p = d.project || {};
    if (p.error) return head('Projet', '') + `<div class="status err">${esc(p.error)}</div>`;
    const dir = p.direction;
    const screen = s => {
      const [cls, label] = STATUS[s.status];
      const f = s.final;
      return `<a class="panel pscreen" href="#versions" data-goto-screen="${esc(s.screen)}">
        ${f?.png ? `<img src="${B}/design/${esc(f.png)}?v=${state.stamp}" alt="" loading="lazy">` : `<div class="pscreen-ph">${s.versions.length ? `${s.versions.length} proposition${s.versions.length > 1 ? 's' : ''} en cours` : 'rien encore'}</div>`}
        <div class="pscreen-b"><div class="pscreen-t"><b>${esc(s.screen)}</b><span class="pill ${cls}">${label}</span></div>
        ${f ? `<div class="m">${esc(labelOf(f.file.replace(/\.html$/, '')))}${f.reading?.nom ? ` · « ${esc(f.reading.nom)} »` : ''}${f.reading?.famille ? ` · ${esc(f.reading.famille)}` : ''}</div>${f.reason ? `<div class="pscreen-r">${esc(f.reason)}</div>` : ''}` : ''}</div></a>`;
    };
    return head(esc(p.name || 'Projet'), p.vision ? esc(p.vision) : 'Remplis la vision avec <code>/design-brief</code>.') + homeTop(d) +
      `<h2 class="sec">Écrans <small>${(p.screens || []).filter(s => s.status === 'choisi').length}/${(p.screens || []).length} choisis</small></h2>
      ${(p.screens || []).length ? `<div class="pscreens">${p.screens.map(screen).join('')}</div>` : '<div class="empty">Liste les écrans dans <code>parcours.md</code>, puis lance <code>/design-craft</code> écran par écran.</div>'}
      <h2 class="sec">Direction retenue</h2>
      <section class="panel pcard pdir-row">
        <div>${dir ? `<div class="pdir"><b>${esc(dir.nom || dir.file)}</b>${dir.familleNom ? ` <span class="tag">${esc(dir.familleNom)}</span>` : ''}<div class="m">${esc(dir.these || '')}</div><div class="m">Depuis l'écran ${esc(dir.screen)} · <a href="#versions" data-version-link="${esc(dir.version)}">voir la proposition</a></div></div>`
          : `<div class="m">${p.tokensDefault ? 'Aucune pour l\'instant : couleurs et typo sont encore celles par défaut. Elle viendra de la proposition que tu choisis.' : 'Tokens définis à la main.'}</div>`}
          <div class="m" style="margin-top:8px"><a href="#couleurs">Ouvrir le design system →</a></div></div>
        <div><div class="pal big">${(p.palette || []).map(c => `<span class="cs" style="background:${esc(c.hex)};flex:1" title="${esc(c.name)} ${esc(c.hex)}"></span>`).join('')}</div>
          <div class="pfonts">${Object.entries(p.fonts || {}).map(([k, f]) => `<div><span class="label">${esc(k)}</span><div style="font-family:var(--font-${esc(k)});font-size:20px">${esc(f)}</div></div>`).join('')}</div></div>
      </section>`;
  },

  vision(d) {
    const order = ['concept', 'brief', 'vision', 'journeys', 'specs'];
    return head('Vision & concept', 'Ce que l\'IA doit comprendre du produit avant de dessiner quoi que ce soit. Rempli avec <code>/design-brief</code> puis <code>/design-concept</code>.') +
      `<div class="docs">${order.map(k => {
        const doc = d.docs[k];
        return `<article class="panel doc md ${isBlank(doc.content) ? 'blank' : ''}"><div class="doc-meta"><span class="label">${esc(doc.title)}</span><code>design/${esc(doc.file)}</code></div>${md(doc.content) || '<p><em>Vide</em></p>'}</article>`;
      }).join('')}</div>`;
  },

  moodboard(d) {
    const refs = d.moodboard.refs || [];
    const card = r => `<button class="panel ref" data-ref="${esc(r.id)}">
        ${r.image ? `<img src="${B}/design/moodboard/${esc(r.image)}?v=${state.stamp}" alt="${esc(r.title)}" loading="lazy">` : `<div class="linkcard">${esc(r.source || host(r.url) || 'lien')}</div>`}
        ${swatches(r.colors)}
        <div class="ref-b">
          <div class="ref-t">${esc(r.title || host(r.url) || 'Sans titre')}</div>
          ${r.verdict || r.kind || r.screen || r.product ? `<div class="ref-meta">${r.verdict === 'avoid' ? '<span class="tag avoid">À éviter</span>' : ''}${[r.circle && CIRCLE[r.circle], r.product, r.screen && `écran ${r.screen}`, r.kind].filter(Boolean).map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}
          ${r.note ? `<div class="ref-n">${esc(r.note)}</div>` : ''}
          ${(r.patterns || []).length ? `<ul class="patterns">${r.patterns.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
          ${r.keep || r.avoid ? `<div class="keepavoid">${r.keep ? `<div class="k"><b>Garder</b> ${esc(r.keep)}</div>` : ''}${r.avoid ? `<div class="a"><b>Éviter</b> ${esc(r.avoid)}</div>` : ''}</div>` : ''}
          ${(r.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}${r.source ? `<span class="tag">${esc(r.source)}</span>` : ''}
        </div></button>`;
    const analysis = d.moodboardAnalysis.replace(/<!--[\s\S]*?-->/g, '').trim();
    return head('Moodboard', 'Les références de ce projet. <code>/design-research</code> les trouve seul ; tu peux aussi glisser une capture ou coller un lien.', `<span class="label">${refs.length} référence${refs.length > 1 ? 's' : ''}</span>`) +
      `<div class="drop" id="drop">
        <div><div class="drop-t">Glisse des images ici</div><div class="drop-s">PNG, JPG, WebP, GIF, SVG · ou colle depuis le presse-papiers</div></div>
        <form id="link-form"><input class="f" name="url" type="url" placeholder="https://dribbble.com/shots/…" style="width:320px" required><button class="btn">Importer le lien</button></form>
        <input type="file" id="file-in" accept="image/*" multiple hidden>
      </div>` +
      auditPanel(d.audit) +
      (analysis ? `<h2 class="sec">Synthèse <small>moodboard/analysis.md</small></h2><article class="panel doc md">${md(analysis)}</article>` : '') +
      (refs.length ? `<div class="masonry">${refs.map(card).join('')}</div>` : `<div class="empty" style="margin-top:18px">Aucune référence pour l'instant.</div>`);
  },

  banque(d) {
    const b = d.bank;
    if (!b) return head('Banque de références', '') + '<div class="empty">Banque illisible.</div>';
    const q = (state.bankQ || '').toLowerCase();
    const match = (...xs) => !q || xs.join(' ').toLowerCase().includes(q);
    const inProject = new Set((d.moodboard.refs || []).map(r => r.bank).filter(Boolean));
    const sites = b.sites.filter(s => (state.bankRejected || s.verdict !== 'reject') && (match(s.title, s.why, s.tags.join(' '), s.mood.join(' '), s.fiche, s.circle) || b.items.some(i => i.site === s.id && match(i.name, i.spec, i.tags.join(' '), i.mood.join(' '), i.type))));
    const img = (site, f) => `${'/bank/sites/'}${encodeURIComponent(site)}/${encodeURIComponent(f)}`;
    const item = (i, s) => `<div class="bitem"><img src="${img(s.id, i.shot || 'hero.jpg')}" loading="lazy" alt=""><div><div><span class="tag">${esc(TYPE_FR[i.type] || i.type)}</span> <b>${esc(i.name)}</b></div><div class="m">${esc(i.spec)}</div>${i.why ? `<div class="m"><b>Pourquoi</b> ${esc(i.why)}</div>` : ''}${i.transpose ? `<div class="m"><b>Transposer</b> ${esc(i.transpose)}</div>` : ''}
      ${inProject.has(i.id) ? '<span class="pill ok">dans le moodboard</span>' : `<button class="btn sm ghost" data-bank-use="${esc(i.id)}">Ajouter au moodboard</button>`}</div></div>`;
    const card = s => `<div class="panel bsite ${s.verdict === 'reject' ? 'rejected' : ''}">
      <a href="${esc(s.finalUrl || s.url)}" target="_blank" rel="noopener"><img class="bsite-hero" src="${img(s.id, 'hero.jpg')}" loading="lazy" alt="${esc(s.title)}"></a>
      <div class="bsite-b"><div class="bsite-t"><b>${esc(s.title)}</b>${s.score ? ` <span class="pill">${s.score}/5</span>` : ''}${s.circle ? ` <span class="tag">${esc(CIRCLE[s.circle] || s.circle)}</span>` : ''}</div>
        <div class="m">${esc(s.host)}${s.source ? ` · trouvé sur ${esc(s.source)}` : ''}${s.projects?.length ? ` · utilisé dans ${esc(s.projects.join(', '))}` : ''}</div>
        ${s.why ? `<div class="bsite-why">${esc(s.why)}</div>` : ''}
        ${s.palette?.length ? swatches(s.palette.map((hex, i) => ({ hex, share: i ? 10 : 30 }))) : ''}
        <details><summary class="m">Relevé (typo, couleurs, mouvement)</summary><pre class="fiche">${esc(s.fiche)}</pre><div class="bshots">${(s.shots || []).map(x => `<a href="${img(s.id, x.file)}" target="_blank" title="${esc(x.role)}"><img src="${img(s.id, x.file)}" loading="lazy" alt="${esc(x.role)}"></a>`).join('')}</div></details>
        ${b.items.filter(i => i.site === s.id).map(i => item(i, s)).join('')}
        <div class="bsite-f">${inProject.has(s.id) ? '<span class="pill ok">site dans le moodboard</span>' : `<button class="btn sm ghost" data-bank-use="${esc(s.id)}">Site → moodboard</button>`}
          <button class="btn sm ghost" data-bank-verdict="${esc(s.id)}" data-v="${s.verdict === 'reject' ? 'keep' : 'reject'}">${s.verdict === 'reject' ? 'Remettre' : 'Rejeter'}</button></div></div></div>`;
    return head('Banque de références', 'Ce que <code>/design-research</code> a trouvé de meilleur, scrapé et mesuré, partagé entre tous tes projets. Chaque élément dit quoi (mesures), pourquoi ça marche et comment le transposer. Claude Code y accède par le MCP <code>getdesign</code>.',
      `<span class="label">${b.kept} sites · ${b.items.length} éléments</span>`) +
      `<div class="panel bank-tools"><input class="f" id="bank-q" placeholder="Filtrer : monumental, scroll, serif, nuit, palette…" value="${esc(state.bankQ || '')}"><label class="chk"><input type="checkbox" data-bank-rejected ${state.bankRejected ? 'checked' : ''}> Voir les rejetés</label></div>` +
      (sites.length ? `<div class="bgrid">${sites.map(card).join('')}</div>` : `<div class="empty" style="margin-top:18px">${b.sites.length ? 'Rien ne correspond.' : 'Banque vide. Dans Claude Code : <code>/design-research</code>, qui cherche, scrape et range ici tout seul.'}</div>`);
  },

  importer(d) {
    const st = { running: 'Import…', done: 'Importé', dup: 'Déjà présent', error: 'Échec', manual: 'Capture requise' };
    const row = i => `<div class="panel imp ${i.status}">
        ${i.ref?.image ? `<img src="${B}/design/moodboard/${esc(i.ref.image)}?v=${state.stamp}" alt="">` : `<div class="imp-ph">${i.status === 'running' ? '…' : esc(host(i.url) || '?')}</div>`}
        <div class="imp-b">
          <div class="imp-t">${esc(i.ref?.title || i.url)}</div>
          <div class="imp-u"><span class="st ${i.status}">${st[i.status]}</span>${i.ref?.via ? ` · ${esc({ capture: 'capture de la page', 'og:image': 'image de partage', image: 'image directe', lien: 'lien seul' }[i.ref.via] || i.ref.via)}` : ''} · <a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(host(i.url))}</a></div>
          ${swatches(i.ref?.colors)}
          ${i.error ? `<div class="imp-err">${esc(i.error)}</div>` : ''}${(i.warnings || []).map(w => `<div class="imp-warn">${esc(w)}</div>`).join('')}
          ${i.ref && !i.ref.image ? `<button class="btn sm" data-ref="${esc(i.ref.id)}">Ouvrir la référence</button>` : ''}
        </div></div>`;
    return head('Ajouter des liens', 'Colle des liens Behance, Dribbble, Mobbin, Godly ou de n\'importe quel site. getdesign récupère l\'image, le titre et les couleurs dominantes, et range tout dans <code>design/moodboard</code>.') +
      `<form id="import-form" class="panel imp-form">
        <textarea class="f" name="urls" rows="4" placeholder="Un lien par ligne&#10;https://dribbble.com/shots/…&#10;https://www.behance.net/gallery/…&#10;https://linear.app" required></textarea>
        <div class="imp-opts">
          <label class="field"><span class="label">Image</span><select class="f" name="capture">
            <option value="auto">Automatique : capture pour un site, image du post pour les galeries</option>
            <option value="1"${d.canCapture ? '' : ' disabled'}>Toujours une capture d'écran de la page</option>
            <option value="0">Toujours l'image de partage (og:image)</option></select></label>
          <label class="field"><span class="label">Tags (optionnel)</span><input class="f" name="tags" placeholder="dashboard, onboarding"></label>
          <button class="btn primary">Importer</button>
        </div>
        ${d.canCapture ? '' : '<div class="hint">Aucun navigateur Chrome, Edge ou Chromium trouvé : les captures d\'écran sont désactivées, l\'image de partage sera utilisée.</div>'}
      </form>` +
      (state.imports.length ? `<h2 class="sec">Imports <small>${state.imports.filter(i => i.status === 'done').length}/${state.imports.length}</small></h2><div class="imp-list">${state.imports.map(row).join('')}</div>` : '') +
      `<h2 class="sec">Pinterest, Instagram, X <small>import manuel</small></h2>
      <p class="page-sub" style="margin:-4px 0 12px">Leurs API sont fermées : fais une capture (⌘⇧4 sur Mac), colle le lien de l'épingle ou du post ci-dessous (facultatif), puis glisse ou colle la capture.</p>
      <div class="drop" id="drop">
        <div><div class="drop-t">Glisse ou colle des captures ici</div><div class="drop-s">PNG, JPG, WebP, GIF, SVG · les couleurs sont calculées automatiquement</div></div>
        <input class="f" id="manual-url" type="url" value="${esc(state.manualUrl || '')}" placeholder="Lien source (https://pinterest.com/pin/…)" style="width:320px">
        <input type="file" id="file-in" accept="image/*" multiple hidden>
      </div>`;
  },

  couleurs(d) {
    const dark = state.theme === 'dark';
    const base = groupEntries(d.tokens.color, ['color']);
    const darkKeys = new Set(groupEntries(d.tokens.$themes?.dark?.color, ['color']).map(e => e.key));
    const bg = cssVar('--color-bg'), surface = cssVar('--color-surface');
    const sw = e => {
      const v = cssVar('--' + kebab(e.name)) || e.value;
      const editKey = dark ? `$themes.dark.${e.key}` : e.key;
      return `<div class="panel sw"><div class="sw-c" style="background:${esc(v)}"><input type="color" value="${hexOf(v)}" data-token="${esc(editKey)}" title="Modifier"></div>
        <div class="sw-b"><div class="sw-name">${esc(e.key.replace(/^color\./, ''))}</div>
        <div class="sw-v"><span>${esc(String(e.value).startsWith('{') ? e.value + ' → ' + hexOf(v) : hexOf(v))}</span>${dark && !darkKeys.has(e.key) ? '<span title="Pas de surcharge sombre">↳ clair</span>' : ''}</div>
        ${/^color\.(bg|surface|border)/.test(e.key) ? '' : `<div class="sw-v"><span>sur bg ${ratioTag(v, bg, 3)}</span><span>surface ${ratioTag(v, surface, 3)}</span></div>`}
        ${e.desc ? `<div class="sw-d">${esc(e.desc)}</div>` : ''}</div></div>`;
    };
    const pairs = [['fg', 'bg'], ['muted', 'bg'], ['fg', 'surface'], ['muted', 'surface'], ['accent-fg', 'accent'], ['accent', 'bg']]
      .filter(([a, b]) => cssVar('--color-' + a) && cssVar('--color-' + b));
    return head('Couleurs', `Palette ${dark ? 'du thème sombre' : 'claire'}. Survole une couleur pour la modifier : <code>tokens.json</code> est mis à jour et tout se régénère.`) + directionBanner(d) +
      `<div class="swatches">${base.map(sw).join('')}</div>
      <h2 class="sec">Contrastes clés <small>WCAG AA : 4.5 texte, 3 interface</small></h2>
      <div class="pairs">${pairs.map(([a, b]) => { const fa = cssVar('--color-' + a), fb = cssVar('--color-' + b);
        return `<div class="pair" style="background:${esc(fb)};color:${esc(fa)}"><div><div style="font-weight:600;font-size:18px">Aa ${esc(a)}</div><div style="font-size:12px;opacity:.8">sur ${esc(b)}</div></div>${ratioTag(fa, fb)}</div>`; }).join('')}</div>`;
  },

  typo(d) {
    const fams = groupEntries(d.tokens.font, ['font']);
    const sizes = groupEntries(d.tokens.fontSize, ['fontSize']).slice().reverse();
    // Textes d'aperçu tirés du projet (direction, vision), jamais d'un exemple générique.
    const sample = d.project?.direction?.these || d.project?.vision?.split(/[.!?]/)[0] || d.config.name || 'Aa Bb Cc';
    const bodySample = d.project?.vision || 'Remplis vision.md (/design-brief) : ce texte d\'aperçu sera celui de ton app.';
    return head('Typographie', 'Familles et échelle, rendues avec les tokens du projet.') + directionBanner(d) +
      `<div class="fam">${fams.map(f => `<div class="pv"><div class="type-meta">${esc(f.key)} · var(--${kebab(f.name)})</div>
        <div class="fam-big" style="font-family:var(--${kebab(f.name)})">Aa Gg</div>
        <div style="font-family:var(--${kebab(f.name)})" class="glyphs">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 € % &amp; @ ( ) → ✓</div>
        <div class="type-meta" style="margin-top:12px">${esc(String(f.value).split(',')[0])}</div></div>`).join('')}</div>
      <h2 class="sec">Échelle</h2>
      <div class="pv">${sizes.map(s => { const big = parseFloat(cssVar('--text-' + kebab(s.name.replace(/^fontSize-/, '')))) >= 1.75;
        return `<div class="type-row"><div class="type-meta">${esc(s.key.replace('fontSize.', ''))}<br>${esc(s.value)}</div>
        <div style="font-size:var(--text-${kebab(s.name.replace(/^fontSize-/, ''))});font-family:${big ? 'var(--font-display)' : 'var(--font-body)'};line-height:${big ? 'var(--leading-tight, 1.1)' : 'var(--leading-snug, 1.3)'};letter-spacing:${big ? 'var(--tracking-tight, 0)' : '0'};${big ? 'font-weight:600' : ''}">
        ${big ? esc(sample) : esc(bodySample)}</div></div>`; }).join('')}</div>`;
  },

  marque(d) {
    const tiles = f => ['bg', 'surface', 'fg'].map(b => `<div class="logo-tile" style="background:var(--color-${b})"><img src="${B}/design/brand/${esc(f)}?v=${state.stamp}" alt="${esc(f)}"></div>`).join('');
    return head('Marque', 'Logos et assets de <code>design/brand/</code>, sur les fonds du projet.') +
      (d.brand.length ? d.brand.map(f => `<h2 class="sec">${esc(f)}</h2><div class="logos">${tiles(f)}</div>`).join('')
        : `<div class="empty">Pas encore de logo pour ${esc(d.config.name || 'ton app')}. Dépose-le (SVG de préférence) dans <code>design/brand/</code>, ou demande à Claude des propositions avec <code>/design-direction</code>.</div>`);
  },

  composants(d) {
    const sp = groupEntries(d.tokens.space, ['space']);
    const rd = groupEntries(d.tokens.radius, ['radius']);
    const kit = `
      <div class="pv"><div class="kit-l">Boutons</div><div class="k-row"><button class="k-btn p">Principal</button><button class="k-btn s">Secondaire</button><button class="k-btn g">Discret</button></div></div>
      <div class="pv"><div class="kit-l">Champ</div><label class="k-lab">Libellé<input class="k-in" placeholder="Saisie"><span class="k-help">Aide</span></label></div>
      <div class="pv"><div class="kit-l">Carte</div><div class="k-card"><div class="k-row" style="justify-content:space-between"><h4>Titre de carte</h4><span class="k-badge warn">Statut</span></div><p>Ligne de description secondaire</p><div class="k-row" style="margin-top:14px;justify-content:space-between"><span class="k-mono" style="font-size:var(--text-xl, 22px);font-weight:600">1 234,56</span><button class="k-btn s">Action</button></div></div></div>
      <div class="pv"><div class="kit-l">Badges</div><div class="k-row"><span class="k-badge">Neutre</span><span class="k-badge ok">Succès</span><span class="k-badge warn">Attention</span><span class="k-badge err">Erreur</span></div></div>
      <div class="pv"><div class="kit-l">Tableau</div><table class="k-table"><thead><tr><th>Nom</th><th>Date</th><th class="r">Valeur</th></tr></thead><tbody>
        <tr><td>Élément A</td><td>2 déc.</td><td class="r k-mono">2 400</td></tr><tr><td>Élément B</td><td>14 déc.</td><td class="r k-mono">860</td></tr><tr><td>Élément C</td><td>20 déc.</td><td class="r k-mono">5 120</td></tr></tbody></table></div>
      <div class="pv"><div class="kit-l">État vide</div><div class="k-empty"><h4>État vide</h4><p>Message qui explique quoi faire ensuite.</p><button class="k-btn p">Action principale</button></div></div>
      <div class="pv"><div class="kit-l">Notification</div><div class="k-toast">Action effectuée<button>Annuler</button></div></div>
      <div class="pv"><div class="kit-l">Espacements · rayons</div><div class="k-scale">${sp.map(s => `<div title="${esc(s.key)} = ${esc(s.value)}" style="width:var(--spacing-${kebab(s.name.replace(/^space-/, ''))});height:var(--spacing-${kebab(s.name.replace(/^space-/, ''))})"></div>`).join('')}</div>
        <div class="k-radius">${rd.map(r => `<div title="${esc(r.key)} = ${esc(r.value)}" style="border-radius:var(--radius-${kebab(r.name.replace(/^radius-/, ''))})"></div>`).join('')}</div></div>`;
    const dir = d.project?.direction;
    const app = `<h2 class="sec">Composants de l'app <small>design/components/*.html</small></h2>` +
      (dir ? `<div class="cmp-row" style="margin-bottom:12px"><span class="m">Tirés de la direction retenue (${esc(dir.nom || dir.file)}) : boutons, cartes, listes… tels qu'ils y sont dessinés.</span><button class="btn sm" data-extract ${state.running ? 'disabled' : ''}>${d.components.length ? 'Ré-extraire' : 'Extraire les composants'}</button></div>` : '') +
      (state.log.length && state.extracting ? `<div class="log" id="log">${esc(state.log.join('\n'))}</div>` : '') +
      (d.components.length ? `<div class="frames">${d.components.map(c => `<div class="panel frame"><div class="frame-h"><b>${esc(c.name)}</b><a class="btn sm ghost" href="${B}/design/components/${esc(c.file)}" target="_blank">Ouvrir ↗</a></div>
        <iframe src="${B}/design/components/${esc(c.file)}?v=${state.stamp}" data-autoheight title="${esc(c.name)}"></iframe></div>`).join('')}</div>`
        : `<div class="empty">${dir ? 'Aucun composant de ton app pour l\'instant. Clique « Extraire les composants » : la proposition retenue est découpée en composants réutilisables (lecteur, cartes, listes…), avec tes tokens. En ligne de commande : <code>getdesign components</code>.'
          : 'Aucun composant de ton app pour l\'instant. Dans Propositions, choisis-en une puis « En faire la direction du projet » : tu pourras ensuite en extraire les composants ici. Quand Claude crée un composant pour l\'app, il l\'ajoute aussi dans <code>design/components/</code>.'}</div>`);
    // Le kit générique (contenu neutre) ne sert qu'à contrôler des tokens encore par défaut : dès que le projet a
    // sa direction ou ses propres tokens, on ne montre plus que les composants de l'app.
    const showKit = d.project?.tokensDefault && !d.components.length;
    return head('Composants', 'Les composants de ton app, rendus avec ses tokens.') + directionBanner(d) + app +
      (showKit ? `<h2 class="sec">Contrôle des tokens <small>formes neutres, sans contenu : elles disparaissent dès que ton projet a sa direction</small></h2><div class="kit" data-theme="${state.theme}">${kit}</div>` : '');
  },

  versions(d) {
    const avail = d.providers || [];
    const form = `<form class="panel cmp" id="cmp-form">
        <div class="cmp-row" style="margin-bottom:8px"><label class="field" style="flex:1;margin:0"><span class="label">Écran du parcours</span><input class="f" name="screen" list="screens-dl" value="${esc(state.screen || '')}" placeholder="Ex : Accueil, Lecteur, Recherche…"></label>
          <datalist id="screens-dl">${(d.screens || []).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        <textarea class="f" name="task" rows="3" placeholder="Décris l'écran et son contenu, pas le design. Ex : Écran d'accueil pour un pratiquant qui ouvre l'app pour lancer vite une sourate : reprise de la dernière écoute, 8 récitateurs, navigation basse. Mobile 390px." required>${esc(state.task || '')}</textarea>
        ${modelsRow(d)}
        <div class="cmp-row"><div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">
          ${(d.active || []).length > 1 ? (d.active || []).map(p => `<label class="chk ${avail.includes(p) ? '' : 'dis'}" title="${avail.includes(p) ? '' : 'Clé API absente du .env'}"><input type="checkbox" name="m" value="${p}" ${avail.includes(p) ? 'checked' : 'disabled'}> ${LABEL[p]}</label>`).join('') : ''}
          <label class="chk"><input type="checkbox" name="diverge" checked> Lectures divergentes</label>
          <label class="chk"><input type="checkbox" name="judge" checked> Critique du juge</label>
          <label class="chk"><input type="checkbox" name="images" checked> Joindre les images du moodboard</label></div>
          <div style="display:flex;gap:12px;align-items:center"><span class="m" id="cost-est" title="Estimation avant lancement (±40 %, réflexion comprise). Aucun appel n'est fait pour l'estimer.">${state.estimate ? `Coût estimé : ${esc(state.estimate.text)} · ${state.estimate.calls.min}${state.estimate.calls.max > state.estimate.calls.min ? `–${state.estimate.calls.max}` : ''} appels` : 'Coût estimé : …'}</span>
          <button class="btn primary" ${state.running || !avail.length ? 'disabled' : ''}>${state.running ? 'Génération…' : 'Explorer avec Gemini'}</button></div></div>
        <div class="hint">Le rendu principal se fait dans Claude Code (<code>/design-craft</code>, sans coût d'API) et arrive ici tout seul. Ce bouton fait explorer par Gemini une direction alternative à celle de l'atelier pour cet écran.</div>
        ${!avail.length ? `<div class="hint">Ajoute <code>GEMINI_API_KEY</code> dans le <code>.env</code> du projet (clé sur <a href="https://aistudio.google.com/apikey" target="_blank">aistudio.google.com/apikey</a>), puis relance le Studio.</div>` : ''}
        ${state.log.length ? `<div class="log" id="log">${esc(state.log.join('\n'))}</div>` : ''}
      </form>`;
    const vs = d.versions;
    const more = (extra = '') => `<details class="panel more" ${state.running || state.log.length ? 'open' : ''}><summary><b>Plus d'options</b> <span class="m">explorer une direction alternative avec Gemini${extra}</span></summary>${form.replace('class="panel cmp"', 'class="cmp"')}</details>`;
    if (!vs.length) return head('Propositions', 'Les directions rendues pour chaque écran de ton parcours.') + `<div class="empty" style="margin:4px 0 18px">Aucune proposition pour l'instant. Dans Claude Code : <code>/design-craft</code>. Elle arrivera ici toute seule.</div>` + more();
    const seg = `<div class="seg" id="vp-seg"><button data-vp-btn="desktop" class="${state.viewport === 'desktop' ? 'on' : ''}">Desktop</button><button data-vp-btn="mobile" class="${state.viewport === 'mobile' ? 'on' : ''}">Mobile</button></div>`;
    // Vue par défaut : toutes les propositions côte à côte. Un clic sur un aperçu ouvre le détail (retour, itérations, fusion).
    if (!state.detail) return head('Propositions', 'Toutes les versions côte à côte. Choisis, garde ou rejette directement ; clique un aperçu pour l\'agrandir.', seg) + gallery(d, vs) + more(', fusionner des propositions');
    const cur = (state.follow ? vs[0] : vs.find(v => v.id === state.version)) || vs[0]; state.version = cur.id;
    // Itérations : v2, v3… sont des passes successives d'une même direction, pas des propositions concurrentes.
    // La grille montre une carte par direction, avec sa dernière passe (« actuelle ») ; les précédentes vont dans l'historique.
    const { keys, fbOf, lin, grid } = propsOf(cur);
    const visible = state.hideRejected ? grid.filter(k => fbOf(k).verdict !== 'reject') : grid;
    const shown = state.focus && keys.includes(state.focus) ? [state.focus] : visible;
    const groups = d.byScreen || [];
    const curGroup = groups.find(g => g.versions.some(v => v.id === cur.id));
    const card = k => {
      const file = k + '.html', fb = cur.feedback?.[file] || {}, st = cur.status?.[k] || (cur.files.includes(file) ? 'done' : '');
      const body = st === 'done' || cur.files.includes(file)
        ? `<div class="viewport" data-vp="${state.viewport}"><iframe src="${B}/design/versions/${esc(cur.id)}/${esc(file)}?v=${state.stamp}" title="${esc(k)}" loading="lazy"></iframe></div>`
        : st === 'error' ? `<div class="status err">${esc(cur.errors?.[k] || 'Erreur')}</div>`
          : st === 'interrupted' ? `<div class="status err">Génération interrompue (processus arrêté). Relance la comparaison.</div>`
            : `<div class="status">${st === 'reading' ? 'Lecture du contexte…' : 'Génération en cours…'}</div>`;
      const rd = cur.readings?.[k] || cur.readings?.[lin.rootOf[k]];
      const fams = d.library?.families || [];
      const famOf = v => fams.find(f => f.id === v || f.name.toLowerCase() === String(v || '').toLowerCase());
      const fam = famOf(rd?.famille);
      const tags = rd ? `${rd.famille ? `<span class="tag">${esc(fam?.name || rd.famille)}</span>` : ''}${rd._exploration ? '<span class="tag explore" title="Piste d\'exploration : ignore ton goût appris et change de famille">exploration</span>' : ''}` : '';
      const cr = cur.critic?.[k];
      const critic = cr ? `<details class="critic ${(cr.sousLeSeuil ?? cr.banal >= 6) ? 'warn' : ''}"><summary title="Note de la critique : banalité de 0 à 10, plus c'est bas, plus la proposition est originale. Premium : plus c'est haut, mieux c'est.">Banalité ${cr.banal}/10 <span class="m">(bas = original)</span>${cr.premium !== undefined ? ` · premium ${cr.premium}/10` : ''}${cr.avant !== undefined ? ` · repris (avant : banal ${cr.avant}/10)` : ''}${cr.pasMieuxQueFroid ? ' · pas mieux qu\'un prompt à froid' : ''}${cr.sansMomentSignature ? ' · moment signature absent' : ''}${cr.besoinsNonServis ? ' · ne sert pas les besoins' : ''}${cr.niveauVsRefs !== undefined ? ` · face aux refs ${cr.niveauVsRefs}/10` : ''}</summary>${(cr.frictions || []).map(x => `<div>· friction : ${esc(x)}</div>`).join('')}${(cr.ecartRefs || []).map(x => `<div>· écart avec les refs : ${esc(x)}</div>`).join('')}${[...(cr.signes || []), ...(cr.signals || [])].map(x => `<div>· ${esc(x)}</div>`).join('')}${cr.propre ? `<div><b>À préserver</b> ${esc(cr.propre)}</div>` : ''}</details>` : '';
      const fr = (cur.frames || []).filter(f => f.startsWith(k + '.t'));
      const frames = fr.length ? `<div class="frames" title="Entrée animée : images pendant le chargement">${fr.map(f => `<a href="${B}/design/versions/${esc(cur.id)}/${esc(f)}?v=${state.stamp}" target="_blank"><img src="${B}/design/versions/${esc(cur.id)}/${esc(f)}?v=${state.stamp}" alt="" loading="lazy"><span>${Number(f.match(/\.t(\d+)/)[1])} ms</span></a>`).join('')}</div>` : '';
      const why = fb.verdict ? `<input class="f reason" data-reason value="${esc(fb.reason || '')}" placeholder="${fb.verdict === 'keep' ? 'Pourquoi tu la gardes' : 'Pourquoi tu la rejettes'}, en une phrase (nourrit ton goût sur ce projet)">` : '';
      const lib = fb.verdict === 'keep' ? `<div class="libsave"><select class="f" data-lib-family>${fams.map(f => `<option value="${esc(f.id)}" ${fam?.id === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select><button class="btn sm ghost" data-lib>Ajouter à la bibliothèque</button></div>` : '';
      const reading = rd ? `<div class="reading">${tags}<b>« ${esc(rd.nom || '')} »</b> ${esc(rd.these || '')}<div class="reading-m">${esc(rd.structure?.archetype || '')}${rd.signature ? ` · signature : ${esc(rd.signature)}` : ''}${(rd.ancrages || []).length ? ` · d'après ${esc(rd.ancrages.map(a => a.reference).join(', '))}` : ''}${rd._proche ? ` · ⚠ proche d'une autre : ${esc(rd._proche)}` : ''}</div></div>` : '';
      return `<div class="panel vcard ${cur.adopted === file ? 'adopted' : ''} ${fb.verdict === 'reject' ? 'rejected' : ''} ${fb.verdict === 'keep' ? 'kept' : ''}" data-file="${esc(file)}">
        <div class="vcard-h"><div><b>${esc(lin.rootOf[k] && lin.rootOf[k] !== k ? `${labelOf(lin.rootOf[k], cur)} · ${labelOf(k, cur)}` : labelOf(k, cur))}</b> <span class="m">${esc(cur.models?.[k] || '')}${cur.divergence?.reprises?.includes(k) ? ' · refaite (trop proche)' : ''}</span></div>
          <div style="display:flex;gap:4px">
          <button class="btn sm ghost ${fb.verdict === 'keep' ? 'on' : ''}" data-verdict="keep" title="À garder pour la fusion">Garder</button>
          <button class="btn sm ghost ${fb.verdict === 'reject' ? 'on' : ''}" data-verdict="reject" title="Rien à reprendre">Rejeter</button>
          ${cur.adopted === file ? '<span class="btn sm ghost" style="color:var(--st-ok)">✓ Choix final</span>' : `<button class="btn sm ghost" data-adopt title="Choix final pour cet écran">Choisir</button>`}
          <button class="btn sm ghost" data-focus="${esc(k)}">${state.focus ? 'Réduire' : 'Agrandir'}</button>
          <a class="btn sm ghost" href="${B}/design/versions/${esc(cur.id)}/${esc(file)}" target="_blank" data-open-vp title="Ouvrir dans un onglet (en mode Mobile : une fenêtre de téléphone)">↗</a></div></div>
        ${lineageBlock(cur, k, lin)}${reading}${critic}${body}${frames}
        ${grid.length < 2 && !state.focus ? '' : `<div class="vcard-f"><div class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-rate="${n}" class="${(fb.rating || 0) >= n ? 'on' : ''}" aria-label="${n} sur 5">★</button>`).join('')}</div>
          <textarea class="f" data-comment placeholder="Ce que tu gardes, ce qui ne va pas…">${esc(fb.comment || '')}</textarea></div>`}${why || lib ? `<div class="vcard-why">${why}${lib}</div>` : ''}</div>`;
    };
    const fuse = `<form class="cmp fuse" id="fuse-form"><div class="cmp-row"><div style="flex:1;display:grid;gap:8px">
        <span class="label">Fusionner ce que tu as gardé</span>
        <input class="f" name="keep" placeholder="Axe par axe, ex : structure:gemini-1, palette:gemini-3, typo:gemini-2 (vide : les propositions « Garder »)">
        <input class="f" name="note" placeholder="Consigne en plus (facultatif)"></div>
        <button class="btn primary" ${state.running ? 'disabled' : ''}>Fusionner</button></div></form>`;
    const costLine = cur.cost || cur.divergence ? `<div class="m" style="margin:8px 0">${cur.cost ? `Coût réel : ${usd(cur.cost.usd)}${cur.estimate?.max != null ? ` (estimé ${usd(cur.estimate.min)} à ${usd(cur.estimate.max)})` : ''} · ${cur.cost.calls} appels` : ''}${cur.divergence ? ` · divergence vérifiée : similarité max ${Math.max(0, ...(cur.divergence.pairs || []).map(x => x.similarite))}/10` : ''}</div>` : '';
    const many = grid.length > 1;
    return subtabs() + `<div class="dhead"><button class="btn sm ghost" data-gallery>← Toutes les versions</button>${seg}</div>
      <div class="page-head"><div>${kicker()}<h1 class="page dtitle" title="${esc(cur.task || '')}">${esc(cur.label || cur.task || cur.id)}</h1><p class="page-sub">${esc(curGroup?.screen || '')} · ${esc(fmtDate(cur.createdAt))}</p></div></div>` +
      (many || cur.adopted ? decision(d, cur, keys, fbOf) : '') +
      (many ? `<div class="vtools"><label class="chk"><input type="checkbox" data-hide-rejected ${state.hideRejected ? 'checked' : ''}> Masquer les rejetées</label></div>` : '') +
      `<div class="vgrid ${state.focus ? 'focus' : ''}">${shown.map(card).join('')}</div>` +
      iterations(d, cur, keys, fbOf) +
      (cur.judge ? `<details class="panel judge md"><summary><span class="label">Critique du juge</span></summary>${md(cur.judge)}</details>` : '') +
      more(many ? ', fusionner des propositions' : '') .replace('</details>', (many ? fuse : '') + costLine + '</details>');
  },

  banc(d) {
    const avail = d.providers || [];
    const b = d.bench || { list: [], score: {} }, sc = b.score || {};
    const scoreHtml = `<div class="panel bench-score"><div><span class="label">Score cumulé</span><div class="big">${sc.total ? `${sc.tauxGetdesign} %` : '—'}</div><div class="m">getdesign gagne ${sc.getdesign || 0} · à froid ${sc.froid || 0} · égalité ${sc.egal || 0}</div></div>
      ${Object.entries(sc.parModele || {}).map(([p, m]) => `<div><span class="label">${esc(LABEL[p] || p)}</span><div class="m">${m.getdesign} / ${m.froid} / ${m.egal}</div></div>`).join('')}</div>`;
    const form = `<form class="panel cmp" id="bench-form">
      <textarea class="f" name="task" rows="2" placeholder="La même demande que pour une comparaison. getdesign et un prompt à froid (même modèle, même brief, rien d'autre) la rendent ; tu votes sans savoir lequel est lequel."></textarea>
      <div class="cmp-row"><div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">
        ${(d.active || []).length > 1 ? (d.active || []).map(p => `<label class="chk ${avail.includes(p) ? '' : 'dis'}"><input type="checkbox" name="m" value="${p}" ${avail.includes(p) ? 'checked' : 'disabled'}> ${LABEL[p]}</label>`).join('') : ''}
        <select class="f" name="version" style="max-width:280px"><option value="">Nouvelle comparaison</option>${d.versions.map(v => `<option value="${esc(v.id)}">Réutiliser : ${esc((v.task || v.id).slice(0, 50))}</option>`).join('')}</select></div>
        <button class="btn primary" ${state.running || !avail.length ? 'disabled' : ''}>${state.running ? 'En cours…' : 'Lancer le banc'}</button></div>
      ${state.log.length ? `<div class="log" id="log">${esc(state.log.join('\n'))}</div>` : ''}</form>`;
    const cur = b.list.find(x => x.id === state.bench) || b.list[0];
    const pair = p => {
      const v = p.vote, src = side => `${B}/design/bench/${esc(cur.id)}/${esc(p.provider)}/${side}.html?v=${state.stamp}`;
      const label = side => v ? ` · <b>${p.reveal?.[side] === 'getdesign' ? 'getdesign' : 'à froid'}</b>${v.choice === side ? ' ✓' : ''}` : '';
      return `<div class="panel bpair" data-pair="${esc(p.provider)}"><div class="vcard-h"><b>Paire ${esc(LABEL[p.provider] || p.provider)}</b>${v ? `<span class="m">${v.winner === 'egal' ? 'égalité' : `gagnant : ${v.winner === 'getdesign' ? 'getdesign' : 'à froid'}`}</span>` : '<span class="m">origine masquée</span>'}</div>
        <div class="bsides">${['a', 'b'].map(side => `<div><div class="bside-h">${side.toUpperCase()}${label(side)} <a href="${src(side)}" target="_blank" data-open-vp title="Ouvrir dans un onglet (en mode Mobile : une fenêtre de téléphone)">↗</a></div><div class="viewport" data-vp="${state.viewport}"><iframe src="${src(side)}" loading="lazy" title="${side}"></iframe></div></div>`).join('')}</div>
        ${v ? (v.reason ? `<div class="vcard-why m">${esc(v.reason)}</div>` : '') : `<div class="vcard-why"><input class="f" data-bench-reason placeholder="Pourquoi (facultatif)"><button class="btn sm" data-vote="a">A</button><button class="btn sm" data-vote="=">Égal</button><button class="btn sm" data-vote="b">B</button></div>`}</div>`;
    };
    return head('Banc d\'essai', 'getdesign fait-il mieux qu\'un prompt à froid ? Même demande, même modèle, deux rendus. Tu votes à l\'aveugle, l\'origine s\'affiche après le vote.',
      `<div class="seg" id="vp-seg"><button data-vp-btn="desktop" class="${state.viewport === 'desktop' ? 'on' : ''}">Desktop</button><button data-vp-btn="mobile" class="${state.viewport === 'mobile' ? 'on' : ''}">Mobile</button></div>`) +
      scoreHtml + form +
      (b.list.length ? `<div class="vlist">${b.list.map(x => `<button class="panel vchip ${x.id === cur.id ? 'on' : ''}" data-bench="${esc(x.id)}"><div class="vchip-t">${esc(x.task || x.id)}</div><div class="vchip-d">${esc(fmtDate(x.createdAt))} · ${x.pairs.filter(p => p.vote).length}/${x.pairs.length} votée(s)</div></button>`).join('')}</div>
        <div class="bgrid">${cur.pairs.map(pair).join('')}${Object.entries(cur.errors || {}).map(([p, e]) => `<div class="status err">${esc(LABEL[p] || p)} : ${esc(e)}</div>`).join('')}</div>`
        : '<div class="empty" style="margin-top:18px">Aucun banc d\'essai pour l\'instant.</div>');
  },

  gout(d) {
    const lib = d.library || { families: [], refs: [] };
    const byFam = f => lib.refs.filter(r => r.family === f.id);
    return head('Ton goût', `Le goût appris reste propre à ce projet (<code>design/taste.md</code>, ${d.taste?.count || 0} verdict${(d.taste?.count || 0) > 1 ? 's' : ''}). Les familles de design et leurs références validées sont partagées entre tes projets (<code>${esc(lib.home)}</code>).`) +
      `<article class="panel doc md">${d.taste?.md ? md(d.taste.md) : '<p>Rien encore : garde ou rejette des propositions (étape 3, Propositions), avec une phrase de raison.</p>'}</article>` +
      `<h2 class="sec">Familles de design</h2><p class="page-sub">Chaque lecture choisit librement sa famille ; ses règles ne servent qu'ensuite, comme garde-fous du rendu. Ajoute ou modifie une famille avec <code>getdesign library family &lt;nom&gt;</code>.</p>` +
      `<div class="fam-grid">${lib.families.map(f => `<details class="panel fam"><summary><b>${esc(f.name)}</b>${f.custom ? ' <span class="tag">à toi</span>' : ''} <span class="m">${byFam(f).length} réf.</span><div class="m">${esc(f.resume)}</div></summary><div class="md">${md(f.body)}</div>
        ${byFam(f).length ? `<div class="lib-refs">${byFam(f).map(r => `<figure class="lib-ref">${r.image ? `<img src="/library/${esc(r.image)}" alt="" loading="lazy">` : ''}<figcaption>${esc(r.title || r.id)}${r.from?.project ? ` <span class="m">· ${esc(r.from.project)}</span>` : ''}</figcaption></figure>`).join('')}</div>
        <button class="btn sm" data-lib-use="${esc(f.id)}">Copier ces références dans le moodboard de ce projet</button>` : ''}</details>`).join('')}</div>`;
  },

  regles(d) {
    return head('Règles', 'Lues par Claude avant tout travail d\'interface. Ajoute tes préférences au fil de l\'eau.') +
      `<article class="panel doc md">${md(d.docs.rules.content)}</article>`;
  },
};

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const fmtDate = s => { try { return new Date(s).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return s || ''; } };

/* ---------- Rendu ---------- */
const route = () => (location.hash.slice(1) || 'projet').split('/')[0];
function render() {
  const d = state.data; if (!d) return;
  // Ne pas écraser une saisie en cours : on rafraîchit au blur.
  const a = document.activeElement;
  if (a && $('#main').contains(a) && /INPUT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'color') { state.pending = true; return; }
  state.pending = false;
  const r = ROUTES.some(([k]) => k === route()) ? route() : 'projet';
  renderSwitcher();
  document.title = `${state.current?.name || d.config.name || 'Design'} · getdesign Studio`;
  const counts = { banque: d.bank?.kept || 0, moodboard: (d.moodboard.refs || []).length, composants: d.components.length, versions: d.versions.length, banc: (d.bench?.list || []).length };
  const st = steps(d);
  const cur = groupOf(r);
  $('#nav').innerHTML = NAV.map(g => {
    const on = g === cur, n = g.id === 'commun' ? counts.banque : g.id === 'refs' ? counts.moodboard : g.id === 'ecrans' ? counts.versions : 0;
    const mark = g.step ? `<span class="nav-n ${st[g.id]?.state || ''}" title="${esc(st[g.id]?.label || '')}">${st[g.id]?.state === 'done' ? '✓' : g.step}</span>` : '';
    return `${g.shared ? '<div class="nav-sep">Partagée entre tes projets</div>' : ''}<a href="#${g.items[0][0]}" class="${on ? 'on' : ''}"${on ? ' aria-current="page"' : ''}><span class="nav-l">${mark}${esc(g.title || g.items[0][1])}</span>${n ? `<span class="count">${n}</span>` : ''}</a>`;
  }).join('');
  const y = scrollY;
  $('#main').innerHTML = pages[r](d);
  $('#main').dataset.page = r;
  for (const el of document.querySelectorAll('.pv, .pair, .logo-tile')) { if (state.theme) el.dataset.theme = state.theme; }
  scrollTo(0, y);
  sizeFrames();
  if (r === 'versions' && $('#cmp-form')) refreshEstimate(state.estimate ? 400 : 0);
}

function sizeFrames() {
  for (const f of document.querySelectorAll('iframe[data-autoheight]')) {
    f.onload = () => { try { f.style.height = Math.min(f.contentDocument.documentElement.scrollHeight, 900) + 'px'; if (state.theme) f.contentDocument.documentElement.dataset.theme = state.theme; } catch {} };
    f.style.height = '200px';
  }
  for (const vp of document.querySelectorAll('.viewport')) {
    const W = vp.dataset.vp === 'mobile' ? 390 : 1440, H = vp.dataset.vp === 'mobile' ? 844 : 900;
    const fr = vp.querySelector('iframe');
    const fit = () => { const s = Math.min(1, vp.clientWidth / W); fr.style.width = W + 'px'; fr.style.height = H + 'px'; fr.style.transform = `scale(${s})`; vp.style.height = H * s + 'px'; if (vp.dataset.vp === 'mobile') fr.style.left = Math.max(0, (vp.clientWidth - W * s) / 2) + 'px'; };
    fit(); new ResizeObserver(fit).observe(vp);
    fr.addEventListener('load', () => { try { if (state.theme) fr.contentDocument.documentElement.dataset.theme = state.theme; } catch {} });
  }
}

async function load() {
  state.data = await api('/api/design');
  render();
  fillMissingColors();
}

/** Importe une liste de liens, l'un après l'autre, avec suivi dans « Ajouter des liens ». */
async function importUrls(urls, { capture = 'auto', tags } = {}) {
  const items = urls.map(url => ({ url, status: 'running' }));
  state.imports = [...items, ...state.imports].slice(0, 40); render();
  for (const it of items) {
    if (isClosed(it.url)) {
      Object.assign(it, { status: 'manual', warnings: ['API fermée : fais une capture et dépose-la plus bas, elle sera liée à ce lien.'] });
      state.manualUrl = it.url;
      render(); continue;
    }
    try {
      const r = await api('/api/import', { method: 'POST', body: { url: it.url, capture, tags } });
      Object.assign(it, { status: r.duplicate ? 'dup' : 'done', ref: r.ref, warnings: r.warnings });
    } catch (e) { Object.assign(it, { status: 'error', error: e.message }); }
    render();
  }
  const ok = items.filter(i => i.status === 'done').length;
  if (route() !== 'importer') toast(ok ? `${ok} référence${ok > 1 ? 's' : ''} importée${ok > 1 ? 's' : ''}` : items[0]?.error || 'Import impossible', !ok && items.some(i => i.status === 'error'));
}

/* ---------- Interactions ---------- */
function toast(msg, err) {
  const t = Object.assign(document.createElement('div'), { className: 'toast' + (err ? ' err' : ''), textContent: msg });
  $('#toasts').append(t); setTimeout(() => t.remove(), err ? 7000 : 3500);
}

/** Couleurs dominantes calculées dans le navigateur (tous formats lisibles par le navigateur). */
async function colorsOf(src) {
  try {
    const img = src instanceof Blob ? await createImageBitmap(src) : await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
    const w = img.width, h = img.height, k = Math.min(1, 200 / Math.max(w, h));
    const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
    return dominantColors(ctx.getImageData(0, 0, c.width, c.height).data);
  } catch { return null; }
}

/** Références sans couleurs (JPEG/WebP importés sans outil système) : on complète depuis le Studio. */
async function fillMissingColors() {
  for (const r of state.data?.moodboard.refs || []) {
    if (!r.image || r.colors || /\.svg$/i.test(r.image) || state.colorTried.has(r.id)) continue;
    state.colorTried.add(r.id);
    const colors = await colorsOf(`${B}/design/moodboard/${r.image}`);
    if (colors?.length) await api(`/api/refs/${r.id}`, { method: 'PATCH', body: { colors } }).catch(() => {});
  }
}

async function addFiles(files) {
  const src = route() === 'importer' ? $('#manual-url')?.value.trim() : '';
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    const imageData = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); });
    const ext = (file.name.match(/\.\w+$/) || ['.' + (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')])[0];
    const colors = file.type === 'image/svg+xml' ? undefined : await colorsOf(file);
    const title = file.name && file.name !== 'image.png' ? file.name.replace(/\.\w+$/, '') : src ? host(src) : '';
    try { await api('/api/refs', { method: 'POST', body: { imageData, imageName: 'x' + ext, title, url: src || undefined, colors: colors || undefined } }); }
    catch (e) { toast(e.message, true); }
  }
  if (src) { state.manualUrl = ''; if ($('#manual-url')) $('#manual-url').value = ''; }
  toast(`${files.length} image${files.length > 1 ? 's' : ''} ajoutée${files.length > 1 ? 's' : ''} au moodboard`);
}

function auditPanel(a) {
  if (!a || !a.total) return '';
  if (a.ok) return `<div class="panel audit ok"><div class="audit-h"><b>✓ Recherche suffisante</b><span class="label">${a.keep} retenues · ${a.products.length} apps</span></div></div>`;
  return `<details class="panel audit"><summary class="audit-h"><b>Recherche encore trop mince</b> <span class="m">${a.issues.length} point${a.issues.length > 1 ? 's' : ''} à combler · lance <code>/design-research</code></span></summary>
    ${a.screens.length ? `<div class="audit-s">${a.screens.map(s => `<span class="tag ${s.refs ? '' : 'avoid'}">${esc(s.name)} · ${s.refs}</span>`).join('')}</div>` : ''}
    ${a.issues.length ? `<ul>${a.issues.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</details>`;
}

function openRef(id) {
  const r = (state.data.moodboard.refs || []).find(x => x.id === id); if (!r) return;
  const bg = document.createElement('div'); bg.className = 'drawer-bg';
  bg.innerHTML = `<div class="drawer" role="dialog" aria-label="Référence">
    <div style="display:flex;justify-content:space-between;align-items:center"><span class="label">Référence</span><button class="btn sm ghost" data-close>Fermer</button></div>
    ${r.image ? `<img src="${B}/design/moodboard/${esc(r.image)}" alt="">` : ''}
    ${swatches(r.colors, true)}${r.description ? `<p class="ref-n">${esc(r.description)}</p>` : ''}
    <div class="field-row">
      <label class="field"><span class="label">Verdict</span><select class="f" data-k="verdict">${[['', '—'], ['keep', 'À suivre'], ['avoid', 'À éviter']].map(([v, l]) => `<option value="${v}" ${(r.verdict || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Type</span><select class="f" data-k="kind">${['', 'screen', 'flow', 'component', 'motion', 'type', 'color', 'imagery', 'brand', 'marketing'].map(v => `<option ${(r.kind || '') === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    </div>
    ${['title:Titre', 'url:Lien', 'product:App d\'origine', 'screen:Écran du parcours', 'patterns:Patterns (un par ligne : quoi + mesures → pourquoi → comment le transposer)', 'note:Note', 'keep:À garder', 'avoid:À éviter', 'tags:Tags (séparés par des virgules)'].map(s => { const [k, ...rest] = s.split(':'); const l = rest.join(':');
      const v = k === 'tags' ? (r.tags || []).join(', ') : k === 'patterns' ? (r.patterns || []).join('\n') : r[k] || '';
      return `<label class="field"><span class="label">${l}</span>${['note', 'keep', 'avoid', 'patterns'].includes(k) ? `<textarea class="f" data-k="${k}">${esc(v)}</textarea>` : `<input class="f" data-k="${k}" value="${esc(v)}">`}</label>`; }).join('')}
    ${r.url ? `<a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener">Ouvrir le lien ↗</a>` : ''}
    <div style="display:flex;justify-content:space-between;margin-top:8px"><button class="btn" data-del style="color:var(--st-hot)">Supprimer</button><button class="btn primary" data-save>Enregistrer</button></div></div>`;
  const close = () => { bg.remove(); if (state.pending) render(); };
  bg.addEventListener('click', async e => {
    if (e.target === bg || e.target.closest('[data-close]')) return close();
    if (e.target.closest('[data-del]')) { await api(`/api/refs/${id}`, { method: 'DELETE' }); close(); return; }
    if (e.target.closest('[data-save]')) {
      const body = {}; for (const f of bg.querySelectorAll('[data-k]')) body[f.dataset.k] = f.dataset.k === 'tags' ? f.value.split(',').map(s => s.trim()).filter(Boolean) : f.dataset.k === 'patterns' ? f.value.split('\n').map(s => s.trim()).filter(Boolean) : f.value;
      await api(`/api/refs/${id}`, { method: 'PATCH', body }); close();
    }
  });
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  document.body.append(bg); bg.querySelector('input,textarea')?.focus();
}

async function feedback(card, patch) {
  const file = card.dataset.file, cur = state.data.versions.find(v => v.id === state.version);
  const prev = cur?.feedback?.[file] || {};
  const body = { file, rating: prev.rating ?? null, verdict: prev.verdict || '', comment: card.querySelector('[data-comment]')?.value ?? prev.comment ?? '', ...patch };
  const m = await api(`/api/versions/${encodeURIComponent(state.version)}/feedback`, { method: 'POST', body });
  Object.assign(cur, m);
}

document.addEventListener('click', async e => {
  const t = e.target;
  const ov = t.closest('[data-open-vp]');
  if (ov && state.viewport === 'mobile') { e.preventDefault(); window.open(ov.href, '_blank', 'popup,width=390,height=844'); return; }
  const cp = t.closest('[data-copy]');
  if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast(`Copié : ${cp.dataset.copy} · colle-le dans Claude Code`); } catch { toast('Copie impossible : sélectionne la commande à la main.', true); } return; }
  const tb = t.closest('[data-theme-btn]');
  if (tb) {
    state.theme = tb.dataset.themeBtn;
    for (const b of document.querySelectorAll('[data-theme-btn]')) b.classList.toggle('on', b === tb);
    return render();
  }
  const sw = t.closest('.drawer [data-hex], .imp [data-hex]');
  if (sw) { navigator.clipboard?.writeText(sw.dataset.hex); return toast(`${sw.dataset.hex} copié`); }
  const ref = t.closest('[data-ref]'); if (ref) return openRef(ref.dataset.ref);
  if (t.closest('#drop') && !t.closest('form') && !t.closest('input')) return $('#file-in').click();
  const v = t.closest('[data-version]'); if (v) { state.follow = false; state.version = v.dataset.version; state.focus = null; state.detail = true; return render(); }
  const ot = t.closest('[data-open-tile]');
  if (ot) { const tl = ot.closest('.gtile'); state.follow = false; state.version = tl.dataset.ver; state.focus = ot.dataset.openTile; state.detail = true; render(); scrollTo(0, 0); return; }
  if (t.closest('[data-gallery]')) { state.detail = false; state.focus = null; render(); scrollTo(0, 0); return; }
  const sf = t.closest('[data-screen-filter]'); if (sf) { state.screenFilter = sf.dataset.screenFilter; return render(); }
  const ft = t.closest('[data-focus-to]'); if (ft) { const lin = lineages(state.data.versions.find(v => v.id === state.version) || {}); const k = ft.dataset.focusTo; state.focus = lin.latest[lin.rootOf[k]] === k ? null : k; render(); return; }
  const f = t.closest('[data-focus]'); if (f) { state.focus = state.focus ? null : f.dataset.focus; return render(); }
  const vp = t.closest('[data-vp-btn]'); if (vp) { state.viewport = vp.dataset.vpBtn; return render(); }
  const card = t.closest('.vcard, .gtile');
  if (card?.dataset.ver) state.version = card.dataset.ver;
  if (card && t.closest('[data-rate]')) { await feedback(card, { rating: Number(t.closest('[data-rate]').dataset.rate) }); return render(); }
  if (card && t.closest('[data-verdict]')) { const v = t.closest('[data-verdict]').dataset.verdict; const prev = state.data.versions.find(x => x.id === state.version)?.feedback?.[card.dataset.file]?.verdict; await feedback(card, { verdict: prev === v ? '' : v }); return render(); }
  if (card && t.closest('[data-lib]')) {
    try { await api('/api/library/save', { method: 'POST', body: { version: state.version, file: card.dataset.file, family: card.querySelector('[data-lib-family]')?.value } }); toast('Ajoutée à la bibliothèque (partagée entre tes projets)'); }
    catch (err) { toast(err.message, true); }
    return;
  }
  const bv = t.closest('[data-bench]'); if (bv) { state.bench = bv.dataset.bench; return render(); }
  const vt = t.closest('[data-vote]');
  if (vt) {
    const bp = vt.closest('[data-pair]'), cur = state.data.bench.list.find(x => x.id === state.bench) || state.data.bench.list[0];
    try { const r = await api(`/api/bench/${encodeURIComponent(cur.id)}/vote`, { method: 'POST', body: { provider: bp.dataset.pair, choice: vt.dataset.vote, reason: bp.querySelector('[data-bench-reason]')?.value || '' } }); toast(r.winner === 'egal' ? 'Égalité notée' : `Gagnant : ${r.winner === 'getdesign' ? 'getdesign' : 'le prompt à froid'}`); await load(); }
    catch (err) { toast(err.message, true); }
    return;
  }
  const bu = t.closest('[data-bank-use]');
  if (bu) { try { const r = await api('/api/bank/use', { method: 'POST', body: { ids: [bu.dataset.bankUse] } }); toast(r.added.length ? 'Ajouté au moodboard de ce projet' : 'Déjà dans le moodboard'); await load(); } catch (err) { toast(err.message, true); } return; }
  const bvd = t.closest('[data-bank-verdict]');
  if (bvd) { try { await api('/api/bank/site', { method: 'POST', body: { id: bvd.dataset.bankVerdict, verdict: bvd.dataset.v } }); await load(); } catch (err) { toast(err.message, true); } return; }
  if (t.closest('[data-bank-rejected]')) { state.bankRejected = t.closest('[data-bank-rejected]').checked; return render(); }
  const lu = t.closest('[data-lib-use]');
  if (lu) { try { const r = await api('/api/library/use', { method: 'POST', body: { family: lu.dataset.libUse } }); toast(`${r.added.length} référence(s) ajoutée(s) au moodboard`); } catch (err) { toast(err.message, true); } return; }
  if (card && t.closest('[data-adopt]')) {
    try {
      await api('/api/adopt', { method: 'POST', body: { version: state.version, file: card.dataset.file } });
      if (state.data.project?.tokensDefault) { await api('/api/adopt', { method: 'POST', body: { version: state.version, file: card.dataset.file, direction: true } }); toast('Choix final, et direction du projet : couleurs et typo mises à jour.'); }
      else toast('Choix final de cet écran.');
      await load();
    } catch (err) { toast(err.message, true); }
    return;
  }
  const dr = t.closest('[data-direction]');
  if (dr) { try { const r = await api('/api/adopt', { method: 'POST', body: { version: state.version, file: dr.dataset.direction, direction: true } }); toast(`Direction du projet : ${r.changed.length + r.added.length} token(s) mis à jour`); await load(); } catch (err) { toast(err.message, true); } return; }
  if (t.closest('[data-revert]')) { try { await api('/api/direction/revert', { method: 'POST' }); toast('Direction annulée : tokens d\'avant restaurés'); await load(); } catch (err) { toast(err.message, true); } return; }
  if (t.closest('[data-extract]')) { state.running = true; state.extracting = true; state.log = ['Extraction…']; render(); try { await api('/api/components/extract', { method: 'POST', body: {} }); } catch (err) { state.running = false; toast(err.message, true); render(); } return; }
  const gs = t.closest('[data-goto-screen]');
  if (gs) { const g = state.data.byScreen?.find(x => x.screen === gs.dataset.gotoScreen); state.screen = gs.dataset.gotoScreen; state.screenFilter = g?.versions.length ? gs.dataset.gotoScreen : ''; state.detail = false; if (g?.versions.length) { state.follow = false; state.version = (g.final?.version) || g.versions[0].id; } return; }
  const vl = t.closest('[data-version-link]'); if (vl) { state.follow = false; state.detail = true; state.version = vl.dataset.versionLink; return; }
});

document.addEventListener('focusout', e => {
  const rs = e.target.closest?.('.vcard [data-reason]');
  if (rs) feedback(rs.closest('.vcard'), { reason: rs.value }).catch(err => toast(err.message, true));
  const c = e.target.closest?.('.vcard [data-comment]');
  if (c) feedback(c.closest('.vcard'), {}).catch(err => toast(err.message, true));
  setTimeout(() => { if (state.pending && !$('#main').contains(document.activeElement)) render(); }, 0);
});

document.addEventListener('input', e => {
  if (e.target.id === 'manual-url') state.manualUrl = e.target.value;
  if (e.target.id === 'bank-q') { state.bankQ = e.target.value; render(); const q = $('#bank-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  if (e.target.closest?.('#cmp-form') && e.target.name === 'task') { state.task = e.target.value; refreshEstimate(600); }
});

document.addEventListener('change', async e => {
  if (e.target.matches('[data-hide-rejected]')) { state.hideRejected = e.target.checked; return render(); }
  if (e.target.matches('[data-model-cfg]')) {
    try { await api('/api/config/models', { method: 'POST', body: { [e.target.name]: e.target.name === 'directions' ? Number(e.target.value) : e.target.value } }); toast('Réglage enregistré dans design.config.json'); }
    catch (err) { toast(err.message, true); }
    e.target.blur();
    await load();
    return refreshEstimate(0);
  }
  if (e.target.closest?.('#cmp-form') && e.target.type === 'checkbox') return refreshEstimate(0);
  if (e.target.id === 'file-in') return addFiles([...e.target.files]);
  if (e.target.matches('input[type=color][data-token]')) {
    await api('/api/token', { method: 'PATCH', body: { key: e.target.dataset.token, value: e.target.value.toUpperCase() } });
    toast(`${e.target.dataset.token} → ${e.target.value.toUpperCase()}`);
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  if (e.target.id === 'link-form') {
    const url = String(fd.get('url')).trim();
    if (isClosed(url)) { state.manualUrl = url; location.hash = 'importer'; toast('API fermée : colle ou glisse une capture, elle sera liée à ce lien.'); return; }
    e.target.reset(); toast('Import en cours…');
    importUrls([url]);
  }
  if (e.target.id === 'import-form') {
    const urls = [...new Set(String(fd.get('urls')).split(/[\s,]+/).map(s => s.trim()).filter(s => /^https?:\/\//i.test(s)))];
    if (!urls.length) return toast('Aucun lien http(s) reconnu', true);
    const tags = String(fd.get('tags') || '').split(',').map(s => s.trim()).filter(Boolean);
    const capture = { auto: 'auto', 1: true, 0: false }[fd.get('capture')];
    e.target.reset();
    importUrls(urls, { capture, tags });
  }
  if (e.target.id === 'iter-form') {
    const feedback = String(fd.get('feedback') || '').trim();
    if (!feedback) return toast('Dis ce qui doit changer', true);
    state.running = true; state.log = ['Itération…']; render();
    try { await api('/api/iterate', { method: 'POST', body: { version: state.version, from: fd.get('from'), feedback } }); }
    catch (err) { state.running = false; toast(err.message, true); render(); }
  }
  if (e.target.id === 'fuse-form') {
    state.running = true; state.log = ['Fusion…']; render();
    try { await api('/api/fuse', { method: 'POST', body: { version: state.version, keep: fd.get('keep'), note: fd.get('note') } }); }
    catch (err) { state.running = false; toast(err.message, true); render(); }
  }
  if (e.target.id === 'bench-form') {
    if (!String(fd.get('task') || '').trim() && !fd.get('version')) return toast('Donne une demande ou choisis une comparaison à réutiliser', true);
    state.running = true; state.log = ['Banc d\'essai…']; render();
    try { await api('/api/bench', { method: 'POST', body: { task: fd.get('task'), only: fd.getAll('m'), version: fd.get('version') || undefined } }); }
    catch (err) { state.running = false; toast(err.message, true); render(); }
  }
  if (e.target.id === 'cmp-form') {
    state.running = true; state.follow = true; state.log = ['Lancement…']; render();
    const body = { task: fd.get('task'), screen: fd.get('screen'), only: fd.getAll('m'), judge: !!fd.get('judge'), images: !!fd.get('images'), diverge: !!fd.get('diverge') };
    try { await api('/api/compare', { method: 'POST', body }); state.task = ''; }
    catch (err) {
      // Au-dessus du plafond generation.maxCostUsd : on demande avant de dépenser.
      if (err.kind === 'cost' && confirm(`${err.message}\n\nLancer quand même ?`)) {
        try { await api('/api/compare', { method: 'POST', body: { ...body, force: true } }); state.task = ''; return; } catch (e2) { err = e2; }
      }
      state.running = false; toast(err.message, true); render();
    }
  }
});

// Glisser-déposer et coller sur le moodboard
const dropRoute = () => ['moodboard', 'importer'].includes(route());
document.addEventListener('dragover', e => { if (dropRoute()) { e.preventDefault(); $('#drop')?.classList.add('over'); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('#drop')?.classList.remove('over'); });
document.addEventListener('drop', async e => {
  if (!dropRoute()) return; e.preventDefault(); $('#drop')?.classList.remove('over');
  const files = [...e.dataTransfer.files];
  if (files.length) return addFiles(files);
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).split('\n')[0].trim();
  if (/^https?:/.test(url)) {
    if (isClosed(url)) { state.manualUrl = url; render(); return toast('Lien noté : dépose maintenant la capture.'); }
    importUrls([url]);
  }
});
document.addEventListener('paste', e => {
  if (!dropRoute() || (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && document.activeElement.id !== 'manual-url')) return;
  const files = [...e.clipboardData.files].filter(f => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); addFiles(files); }
});

window.addEventListener('hashchange', () => { state.focus = null; if (route() !== 'versions') state.detail = false; render(); scrollTo(0, 0); });

/* ---------- Live ---------- */
function connect() {
  const es = new EventSource('/events?p=' + encodeURIComponent(PID));
  es.onopen = () => $('#live').classList.remove('off');
  es.onerror = () => $('#live').classList.add('off');
  es.addEventListener('change', async ev => {
    const { files } = JSON.parse(ev.data);
    state.stamp = Date.now();
    if (files.some(f => f.startsWith('build') || f === 'tokens.json')) {
      const l = $('#project-tokens'); l.href = B + '/tokens.css?v=' + state.stamp;
      await new Promise(ok => { l.onload = ok; setTimeout(ok, 400); });
    }
    await load();
  });
  es.addEventListener('log', ev => {
    const { msg, level } = JSON.parse(ev.data);
    state.log.push(msg); const l = $('#log'); if (l) { l.textContent = state.log.join('\n'); l.scrollTop = l.scrollHeight; }
    if (level === 'error') { state.running = false; toast(msg, true); render(); }
  });
  es.addEventListener('components-done', () => { state.running = false; state.extracting = false; toast('Composants extraits'); load(); });
  es.addEventListener('bench-done', ev => {
    const { id } = JSON.parse(ev.data);
    state.running = false; state.bench = id; toast('Banc d\'essai prêt : vote à l\'aveugle'); load();
  });
  es.addEventListener('compare-done', ev => {
    const { id } = JSON.parse(ev.data);
    state.running = false; state.follow = false; state.version = id; state.focus = null; toast('Comparaison terminée'); load();
  });
}

boot();

/* ---------- Projets : un espace par app ---------- */
async function boot() {
  let list;
  try { list = await api('/api/projects'); } catch { list = { projects: [], defaultId: null }; }
  state.projects = list.projects;
  if (!PID || !list.projects.some(p => p.id === PID && !p.missing)) {
    const wanted = PID;
    const last = localStorage.getItem('getdesign.project');
    PID = (list.projects.find(p => p.id === last && !p.missing) || list.projects.find(p => p.id === list.defaultId) || list.projects.find(p => !p.missing))?.id || '';
    if (wanted && wanted !== PID) toast(`Projet « ${wanted} » introuvable`, true);
    if (PID) history.replaceState(null, '', `?p=${encodeURIComponent(PID)}${location.hash}`);
  }
  if (!PID) { renderSwitcher(); $('#nav').innerHTML = ''; $('#main').innerHTML = noProjectPage(); return; }
  B = '/p/' + encodeURIComponent(PID);
  localStorage.setItem('getdesign.project', PID);
  state.current = list.projects.find(p => p.id === PID);
  $('#project-tokens').href = B + '/tokens.css';
  renderSwitcher();
  try { await load(); } catch (e) { $('#main').innerHTML = `<div class="empty">Impossible de lire le dossier design de ce projet : ${esc(e.message)}</div>`; }
  connect();
  setInterval(refreshProjects, 15000);
}

async function refreshProjects() {
  try {
    const l = await api('/api/projects');
    state.projects = l.projects; state.current = l.projects.find(p => p.id === PID) || state.current;
    if (!$('.psw-menu')) renderSwitcher();
  } catch {}
}

const short = p => String(p || '').replace(/^\/(Users|home)\/[^/]+/, '~');

function renderSwitcher() {
  const c = state.current;
  const n = (state.projects || []).length;
  $('#proj-switch').innerHTML = `<button class="psw" data-psw aria-haspopup="true" title="Changer de projet">
      <span class="psw-mark" aria-hidden="true">${esc((c?.name || '+').trim().charAt(0).toUpperCase())}</span>
      <span class="psw-t"><span class="proj">${esc(c?.name || 'Aucun projet')}</span><span class="psw-path">${esc(c ? short(c.root) : 'Ajoute une app')}</span></span>
      <span class="psw-caret" aria-hidden="true">${n > 1 ? n + ' ' : ''}▾</span>
    </button>`;
}

function switcherMenu() {
  const items = (state.projects || []).map(p => `<button class="psw-item${p.id === PID ? ' on' : ''}" data-go="${esc(p.id)}" ${p.missing ? 'disabled' : ''}>
      <b>${esc(p.name)}${p.busy ? ' <span class="busy" title="Une génération tourne">●</span>' : ''}</b><span>${esc(short(p.root))}${p.missing ? ' · dossier introuvable' : ''}</span></button>`).join('');
  const m = document.createElement('div'); m.className = 'psw-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<div class="label">Projets</div>${items || '<div class="hint">Aucun projet</div>'}
    <div class="psw-sep"></div>
    <button class="psw-item" data-add><b>+ Ajouter un projet</b><span>Le dossier d'une autre app</span></button>
    ${state.current ? `<button class="psw-item" data-rename><b>Renommer « ${esc(state.current.name)} »</b></button>
    <button class="psw-item" data-forget><b>Retirer du Studio</b><span>Ne supprime aucun fichier</span></button>` : ''}`;
  return m;
}

function goProject(id) {
  if (id === PID) return;
  localStorage.setItem('getdesign.project', id);
  // Rechargement complet : état, journal, imports en cours et live reload repartent de zéro pour le nouveau projet.
  location.href = `/?p=${encodeURIComponent(id)}${location.hash || ''}`;
}

document.addEventListener('click', async e => {
  const menu = $('.psw-menu');
  if (e.target.closest('[data-psw]')) { if (menu) return menu.remove(); await refreshProjects(); $('#proj-switch').append(switcherMenu()); return; }
  if (e.target.closest('[data-add-first]')) return openAddProject();
  if (!menu) return;
  if (!e.target.closest('.psw-menu')) return menu.remove();
  const go = e.target.closest('[data-go]');
  if (go) return goProject(go.dataset.go);
  if (e.target.closest('[data-add]')) { menu.remove(); return openAddProject(); }
  if (e.target.closest('[data-rename]')) {
    menu.remove();
    const name = prompt('Nom du projet', state.current.name);
    if (name?.trim()) {
      try { await api(`/api/projects/${encodeURIComponent(PID)}`, { method: 'PATCH', body: { name } }); await refreshProjects(); renderSwitcher(); render(); } catch (err) { toast(err.message, true); }
    }
    return;
  }
  if (e.target.closest('[data-forget]')) {
    menu.remove();
    if (!confirm(`Retirer « ${state.current.name} » du Studio ?\nSon dossier design/ reste intact : tu pourras le rajouter.`)) return;
    try { await api(`/api/projects/${encodeURIComponent(PID)}`, { method: 'DELETE' }); localStorage.removeItem('getdesign.project'); location.href = '/'; } catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('.psw-menu')?.remove(); });

function noProjectPage() {
  return `<div class="empty" style="margin-top:10vh">
    <h2 style="margin-top:0">Bienvenue dans getdesign Studio</h2>
    Chaque app a son propre espace : moodboard, tokens, versions, goût appris.<br>
    Ajoute le dossier d'une app pour commencer.<br><br><button class="btn primary" data-add-first>+ Ajouter un projet</button></div>`;
}

function openAddProject() {
  const bg = document.createElement('div'); bg.className = 'drawer-bg';
  bg.innerHTML = `<div class="drawer" role="dialog" aria-label="Ajouter un projet">
    <div style="display:flex;justify-content:space-between;align-items:center"><span class="label">Ajouter un projet</span><button class="btn sm ghost" data-close>Fermer</button></div>
    <p class="hint">Choisis le dossier de l'app (celui qui contient, ou contiendra, <code>design/</code>). Chaque projet garde tout dans son propre dossier ; seule la bibliothèque de références est partagée.</p>
    <label class="field"><span class="label">Dossier de l'app</span><input class="f" data-path placeholder="~/mon-app" autocomplete="off"></label>
    <label class="field"><span class="label">Nom affiché (facultatif)</span><input class="f" data-name placeholder="Mon app"></label>
    <div class="browse" data-browse></div>
    <div data-msg></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px"><button class="btn primary" data-submit>Ajouter ce dossier</button></div></div>`;
  document.body.append(bg);
  const input = bg.querySelector('[data-path]');
  const browseTo = async path => {
    try {
      const r = await api('/api/browse?path=' + encodeURIComponent(path || '~'));
      input.value = r.path;
      bg.querySelector('[data-msg]').innerHTML = '';
      bg.querySelector('[data-browse]').innerHTML = `<div class="browse-h"><span class="mono">${esc(short(r.path))}</span>${r.hasDesign ? '<span class="tag">design/ trouvé</span>' : ''}</div>
        ${r.parent ? `<button class="browse-i" data-dir="${esc(r.parent)}">↑ Dossier parent</button>` : ''}
        ${r.dirs.map(d => `<button class="browse-i" data-dir="${esc(d.path)}">${esc(d.name)}${d.hasDesign ? ' <span class="tag">design/</span>' : ''}</button>`).join('') || '<div class="hint">Aucun sous-dossier</div>'}`;
    } catch (err) { bg.querySelector('[data-browse]').innerHTML = `<div class="hint">${esc(err.message)}</div>`; }
  };
  browseTo(state.current ? state.current.root.replace(/\/[^/]+$/, '') || '/' : '~');
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); browseTo(input.value); } });
  const submit = async initIt => {
    const msg = bg.querySelector('[data-msg]');
    const r = await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: input.value, name: bg.querySelector('[data-name]').value, init: !!initIt }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      toast(j.created ? `Projet ajouté : ${j.project.name}` : `Déjà enregistré : ${j.project.name}`);
      if (j.project.id === PID) bg.remove(); else goProject(j.project.id);
    } else if (j.needsInit) {
      msg.innerHTML = `<div class="hint">${esc(j.error)} getdesign peut l'installer ici : dossier design/, skills Claude Code et section Design dans CLAUDE.md. Rien d'existant n'est écrasé.</div>
        <button class="btn" data-init style="margin-top:8px">Installer getdesign dans ce dossier</button>`;
    } else msg.innerHTML = `<div class="hint" style="color:var(--st-hot)">${esc(j.error || r.statusText)}</div>`;
  };
  bg.addEventListener('click', e => {
    if (e.target === bg || e.target.closest('[data-close]')) return bg.remove();
    const d = e.target.closest('[data-dir]'); if (d) return browseTo(d.dataset.dir);
    if (e.target.closest('[data-submit]')) return submit(false);
    if (e.target.closest('[data-init]')) return submit(true);
  });
  input.focus();
}
